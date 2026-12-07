on run
 set appTitle to "TD_DESK_EDITION"
 set supportDir to (POSIX path of (path to application support from user domain)) & appTitle & "/"
 try
  set launcher to do shell script "/bin/cat " & quoted form of (supportDir & "active-launcher")
  set activePID to ""
  try
   set candidatePID to do shell script "/bin/cat " & quoted form of (supportDir & "current-pid")
   if (candidatePID as integer) > 1 then
    set proc to do shell script "/bin/ps -p " & (candidatePID as integer) & " -o command="
    if proc contains ("Open " & appTitle & ".command") then set activePID to candidatePID
   end if
  end try
  if activePID is not "" then
   set action to button returned of (display dialog "The local engine is running on this Mac." with title appTitle buttons {"Restart engine", "Show status", "Open chat"} default button "Open chat")
   if action is "Show status" then
    set buildLine to do shell script "/bin/cat " & quoted form of (supportDir & "current-build")
    display dialog "Engine running. Process and build: " & buildLine with title appTitle buttons {"OK"} default button 1
    return
   else if action is "Restart engine" then
    display dialog "Restarting interrupts a reply in progress." with title appTitle buttons {"Cancel", "Restart"} default button "Cancel" cancel button "Cancel"
    do shell script "/bin/kill -TERM " & (activePID as integer)
    repeat 60 times
     try
      do shell script "/bin/kill -0 " & (activePID as integer)
      delay 0.25
     on error
      exit repeat
     end try
    end repeat
   end if
  end if
  do shell script "/usr/bin/open " & quoted form of launcher
 on error errText number errCode
  if errCode is not -128 then display dialog ("Open the .command file inside your latest TD Desk folder to reconnect the app. " & errText) with title appTitle buttons {"OK"} default button 1
 end try
end run
