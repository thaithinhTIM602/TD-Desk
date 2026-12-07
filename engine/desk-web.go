// TD Desk's local browser interface. It serves the bundled UI and forwards only
// these inference endpoints to an authenticated engine on the loopback address.
package main

import (
	"context"
	"crypto/subtle"
	"errors"
	"flag"
	"fmt"
	"log"
	"mime"
	"net"
	"net/http"
	"net/http/httputil"
	"net/url"
	"os"
	"os/signal"
	"path"
	"path/filepath"
	"strconv"
	"strings"
	"syscall"
	"time"
)

var edition = "Mini"

func isBook() bool { return edition == "MacBook" }
func editionFolder() string {
	if isBook() {
		return "TD Desk"
	}
	return "TD Desk Mini"
}
func launcherName() string { return "Open " + editionFolder() + ".command" }

// Browsers store pending drafts by origin. Keep the origin across ordinary restarts.
func listenForDesk(state string, explicit int) (net.Listener, error) {
	bind := func(port int) (net.Listener, error) {
		return net.Listen("tcp4", net.JoinHostPort("127.0.0.1", strconv.Itoa(port)))
	}
	if explicit != 0 {
		return bind(explicit)
	}
	release, err := studioLock(state, "browser-origin", false)
	if err != nil {
		return bind(0)
	}
	defer release()
	const name = "browser-origin.json"
	var preferred int
	if readJSON(filepath.Join(state, name), &preferred) == nil && preferred >= 1024 && preferred <= 65535 {
		if l, err := bind(preferred); err == nil {
			return l, nil
		}
		// A separate launch may still own the saved port. Leave it available for the next restart.
		return bind(0)
	}
	l, err := bind(0)
	if err == nil {
		if saveErr := atomicValue(state, name, l.Addr().(*net.TCPAddr).Port); saveErr != nil {
			log.Print("Could not remember the local browser address: ", saveErr)
		}
	}
	return l, err
}

func main() {
	enginePort := flag.Int("engine-port", 0, "loopback port of llama-server")
	notesPort := flag.Int("notes-port", 0, "loopback port of the notes model")
	browserPort := flag.Int("browser-port", 0, "loopback port of this interface, zero reuses this notebook's local port when available")
	keyPath := flag.String("key-file", "", "local session key")
	urlPath := flag.String("url-file", "", "write the listening origin here")
	uiDir := flag.String("ui", "ui", "bundled frontend directory")
	notebook := flag.String("notebook", "", "local folder for saved source notes")
	models := flag.String("image-models", "models", "local verified creative weights")
	imageCLI := flag.String("image-cli", "", "bundled image executable")
	encoder := flag.String("ffmpeg", "", "bundled video executable")
	background := flag.Bool("background-updates", false, "run the daily update check and exit")
	refresh := flag.Bool("refresh-only", false, "run the Wi-Fi reference check and exit")
	manual := flag.Bool("refresh-now", false, "refresh public sources now and exit")
	speech := flag.String("speech-cli", "", "bundled lecture recognizer")
	finder := flag.String("finder", "", "queue selected Finder files")
	kit := flag.String("kit", "", "active kit directory")
	prepareEngine := flag.Bool("prepare-mac-runtime", false, "verify and locate the bundled Mac engine")
	releaseAction := flag.String("release", "", "manage owner-signed bundles")
	quality := flag.String("quality", "", "download or register optional model packs")
	pidList := flag.String("engine-pids", "", "local model process IDs for optional memory measurements")
	studyPreset := flag.String("study-preset", "", "prepare study and speed-comparison presets")
	engineExe := flag.String("engine-exe", "", "local engine executable")
	studyState := flag.String("study-session", "", "session-specific performance settings")
	assetPath := flag.String("check-model", "", "verify a model against its installation checksum")
	assetSize := flag.Int64("model-bytes", 0, "expected size of the verified model")
	assetHash := flag.String("model-digest", "", "expected SHA-256 digest of the model")
	utility := flag.String("utility", "", "offline setup utility")
	sectionsBuild := flag.Bool("sections-build", false, "print the sections build identity")
	flag.Parse()
	if *sectionsBuild {
		fmt.Println(deskVersion, edition)
		return
	}
	if *notebook == "" {
		config, err := os.UserConfigDir()
		if err != nil {
			log.Fatal("Cannot locate the current user's notebook folder.")
		}
		*notebook = filepath.Join(config, editionFolder(), "Notes")
	}
	stateDir := filepath.Dir(*notebook)
	http.DefaultTransport = airTransport{inner: http.DefaultTransport}
	if *utility != "" {
		args := flag.Args()
		var err error
		switch {
		case (*utility == "illustration-ready" || *utility == "illustration") && len(args) == 0:
			err = prepareIllustration(*kit, stateDir, *utility == "illustration")
		case *utility == "adopt" && len(args) == 0:
			err = adoptPack6(*kit, stateDir)
		case *utility == "usb" && len(args) == 2:
			err = buildUSB(*kit, args[0], stateDir, args[1] == "installed")
		case *utility == "repair" && len(args) == 2:
			err = repair6(context.Background(), stateDir, *kit, args[0], args[1])
		case *utility == "budget" && len(args) == 1:
			var amt int64
			amt, err = strconv.ParseInt(args[0], 10, 64)
			if err == nil {
				err = sixReserve(stateDir, amt)
			}
		default:
			err = fmt.Errorf("Invalid offline utility arguments")
		}
		if err != nil {
			fmt.Fprintln(os.Stderr, err)
			os.Exit(1)
		}
		return
	}
	if *assetPath != "" {
		if e := verifyModelAsset(stateDir, *assetPath, *assetSize, *assetHash); e != nil {
			log.Fatal(e)
		}
		return
	}
	if *studyPreset != "" {
		cfg, e := configureStudy(*studyPreset, *engineExe, *kit, stateDir)
		if e != nil {
			log.Fatal(e)
		}
		if cfg.Separate {
			fmt.Println("dedicated")
		} else {
			fmt.Println("shared")
		}
		return
	}
	if *prepareEngine {
		path, err := prepareMacRuntime(*kit, stateDir)
		if err != nil {
			log.Fatal(err)
		}
		fmt.Println(path)
		return
	}
	if *quality != "" {
		if e := advancedModel(context.Background(), stateDir, *quality); e != nil {
			log.Fatal(e)
		}
		return
	}
	if *finder != "" {
		id, e := importFinder(stateDir, *finder, flag.Args())
		if e != nil {
			log.Fatal(e)
		}
		fmt.Println(id)
		return
	}
	if *releaseAction != "" {
		if e := releaseCommand(stateDir, *kit, *releaseAction, flag.Args()); e != nil {
			log.Fatal(e)
		}
		return
	}
	cleanChats := func() {
		if err := purgeExpiredChats(stateDir, time.Now()); err != nil {
			log.Printf("Chat cleanup: %v", err)
		}
	}
	if *background {
		cleanChats()
		_, _ = refreshDesk(context.Background(), stateDir, false)
		return
	}
	if *refresh || *manual {
		cleanChats()
		msg, e := refreshDesk(context.Background(), stateDir, *manual)
		if e != nil {
			log.Fatal(e)
		}
		fmt.Println(msg)
		return
	}
	if *enginePort < 1 || *enginePort > 65535 {
		log.Fatal("Invalid engine port")
	}
	data, err := os.ReadFile(*keyPath)
	if err != nil {
		log.Fatal(err)
	}
	key := strings.TrimSpace(string(data))
	if key == "" {
		log.Fatal("Missing session key")
	}
	listener, err := listenForDesk(stateDir, *browserPort)
	if err != nil {
		log.Fatal(err)
	}
	defer listener.Close()
	host := listener.Addr().String()
	origin := "http://" + host
	if *notesPort == 0 {
		*notesPort = *enginePort
	}
	if *notesPort < 1 || *notesPort > 65535 {
		log.Fatal("Invalid notes port")
	}
	makeProxy := func(port int) *httputil.ReverseProxy {
		target := &url.URL{Scheme: "http", Host: net.JoinHostPort("127.0.0.1", strconv.Itoa(port))}
		return &httputil.ReverseProxy{
			Rewrite: func(r *httputil.ProxyRequest) {
				r.SetURL(target)
				r.Out.Host = target.Host
				r.Out.Header.Del("Origin")
				r.Out.Header.Set("Authorization", "Bearer "+key)
			},
			Transport:     &http.Transport{Proxy: nil, DisableCompression: true},
			FlushInterval: -1,
		}
	}
	lab := &studio{webOrigin: origin, speech: *speech, kit: *kit, state: stateDir, models: *models, imageCLI: *imageCLI, ffmpeg: *encoder, router: "http://127.0.0.1:" + strconv.Itoa(*enginePort), key: key}
	for _, v := range strings.Split(*pidList, ",") {
		if pid, e := strconv.Atoi(v); e == nil && pid > 0 {
			lab.enginePIDs = append(lab.enginePIDs, pid)
		}
	}
	if *studyState != "" {
		if err := readJSON(*studyState, &lab.study); err != nil {
			log.Fatal(err)
		}
	}
	lab.study.Separate = *notesPort != *enginePort
	proxy, noteProxy := makeProxy(*enginePort), makeProxy(*notesPort)
	_ = mime.AddExtensionType(".mjs", "application/javascript")
	_ = mime.AddExtensionType(".bcmap", "application/octet-stream")
	notesHandler := noteProxy.ServeHTTP
	if lab.study.Separate {
		notesHandler = lab.notesProxy(noteProxy, proxy)
	}
	assets := http.FileServer(http.Dir(*uiDir))
	methods := map[string]string{
		"/v1/models": http.MethodGet, "/v1/embeddings": http.MethodPost, "/v1/rerank": http.MethodPost,
		"/v1/chat/completions": http.MethodPost, "/apply-template": http.MethodPost, "/tokenize": http.MethodPost,
	}
	handler := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		if r.URL.Path == "/" && r.URL.Query().Get("workspace") == "chat" {
			w.Header().Set("X-Frame-Options", "SAMEORIGIN")
			w.Header().Set("Content-Security-Policy", "frame-ancestors 'self'")
		} else {
			w.Header().Set("X-Frame-Options", "DENY")
		}
		w.Header().Set("Referrer-Policy", "no-referrer")
		w.Header().Set("Cache-Control", "no-store")
		if r.Host != host || (r.Header.Get("Origin") != "" && r.Header.Get("Origin") != origin) {
			http.Error(w, "Wrong origin", http.StatusForbidden)
			return
		}
		method, inference := methods[r.URL.Path]
		notes := r.URL.Path == noteRoute || strings.HasPrefix(r.URL.Path, noteRoute+"/")
		inStudio := strings.HasPrefix(r.URL.Path, "/desk/studio/")
		if strings.HasPrefix(r.URL.Path, "/desk/play/") {
			lab.play(w, r)
			return
		}
		inLab := strings.HasPrefix(r.URL.Path, "/desk/lab/")
		if inference || notes || inStudio || inLab {
			if subtle.ConstantTimeCompare([]byte(r.Header.Get("Authorization")), []byte("Bearer "+key)) != 1 {
				http.Error(w, "Reopen the launcher to connect", http.StatusUnauthorized)
				return
			}
			if inLab {
				lab.labAPI(w, r)
				return
			}
			if inStudio {
				lab.route(w, r)
				return
			}
			if notes {
				dir := *notebook
				p := r.URL.Query().Get("course")
				if p == "" {
					selected, e := currentCourse(stateDir)
					if e != nil {
						http.Error(w, "Could not open the notebook.", 500)
						return
					}
					if e = migrateOldNotebook(stateDir, selected.ID); e != nil {
						http.Error(w, e.Error(), 500)
						return
					}
					p = selected.ID
				}
				if p != "" {
					if !ident.MatchString(p) {
						http.Error(w, "Invalid course.", 400)
						return
					}
					if _, e := os.Stat(filepath.Join(courseDir(stateDir), p+".json")); e != nil {
						http.Error(w, "Course unavailable.", 404)
						return
					}
					dir = filepath.Join(stateDir, "CourseNotes", p)
				}
				handleNotes(dir, w, r)
				return
			}
			if r.Method != method {
				http.Error(w, "Wrong method", http.StatusMethodNotAllowed)
				return
			}
			r.Body = http.MaxBytesReader(w, r.Body, 48<<20)
			if r.URL.Path == "/v1/chat/completions" && lab.study.Reasoning.Quick > 0 {
				if err := lab.study.Reasoning.applyRequest(r); err != nil {
					http.Error(w, "Invalid chat request.", http.StatusBadRequest)
					return
				}
			}
			if r.URL.Path == "/v1/chat/completions" && r.Header.Get("X-TD-Reply") != "" {
				lab.trackedReply(w, r)
				return
			}
			if r.URL.Path == "/v1/embeddings" || r.URL.Path == "/v1/rerank" {
				if !lab.study.Separate {
					lab.inferenceLane.Lock()
					defer lab.inferenceLane.Unlock()
					if r.Context().Err() != nil {
						return
					}
				}
				notesHandler(w, r)
				return
			}
			if r.URL.Path != "/v1/models" {
				if !lab.lockForReply(r.Context()) {
					// A waiting caller disconnected or cancelled the request.
					return
				}
				defer lab.heavy.Unlock()
				lab.inferenceLane.Lock()
				defer lab.inferenceLane.Unlock()
				if r.Context().Err() != nil {
					return
				}
				lab.lastStudy.Store(time.Now().Unix())
				defer func() { lab.lastStudy.Store(time.Now().Unix()) }()
			}
			if r.URL.Path == "/v1/chat/completions" {
				lab.withCheckpoint(w, r, proxy)
			} else {
				proxy.ServeHTTP(w, r)
			}
			return
		}
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			http.NotFound(w, r)
			return
		}
		if r.URL.Path != "/" && (path.Ext(r.URL.Path) == "" || path.Clean(r.URL.Path) != r.URL.Path) {
			http.NotFound(w, r)
			return
		}
		if r.URL.Path == "/campus.html" {
			http.Redirect(w, r, "/", http.StatusTemporaryRedirect)
			return
		}
		if r.URL.Path == "/" && os.Getenv("TD_SAFE") == "1" {
			http.ServeFile(w, r, filepath.Join(*uiDir, "safe.html"))
			return
		}
		assets.ServeHTTP(w, r)
	})
	server := &http.Server{Handler: handler, ReadHeaderTimeout: 8 * time.Second}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	go lab.manageStudyIdle(ctx)
	go func() {
		if os.Getenv("TD_TRIAL") == "1" {
			return
		}
		_, _ = refreshDesk(ctx, stateDir, false)
	}()
	// The same maintenance runs in the launch agent when the browser is closed.
	go func() {
		cleanChats()
		ticker := time.NewTicker(time.Minute)
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
				cleanChats()
			}
		}
	}()
	server.BaseContext = func(net.Listener) context.Context { return ctx }
	if !isBook() && os.Getenv("TD_TRIAL") != "1" {
		go lab.runLessons(ctx)
	}
	stopped := make(chan struct{})
	go func() {
		defer close(stopped)
		<-ctx.Done()
		grace, cancel := context.WithTimeout(context.Background(), 8*time.Second)
		defer cancel()
		if err := server.Shutdown(grace); err != nil {
			_ = server.Close()
		}
	}()
	if err := os.WriteFile(*urlPath, []byte(origin+"\n"), 0600); err != nil {
		log.Fatal(err)
	}
	fmt.Println("TD Desk is listening on your Mac.")
	if err := server.Serve(listener); err != nil && !errors.Is(err, http.ErrServerClosed) {
		log.Fatal(err)
	}
	if ctx.Err() != nil {
		<-stopped
	}
}
