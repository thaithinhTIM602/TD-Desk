import {element, renderAnswer} from "./view.js";

export function opinionMarkdown(turn) {
  const review = turn.review;
  if (!review?.answer) return "";
  return "\n\n## Second opinion · " + review.model + (review.complete === false ? " (incomplete)" : "") + "\n\n" + review.answer;
}

export function createSecondOpinions({primary, optional, optionalReady, optionalVision, modelOf, turns, fitHistory, request, streamAnswer, begin, end, save, status}) {
  return function addSecondOpinion(article, turn) {
    if (!turn.complete || turn.engine === "Currency calculator" || turn.engine === "Quick math") return;
    const original = turn.modelName || modelOf(turn.engine);
    const image = Array.isArray(turn.content) && turn.content.some(p => p.type === "image_url");
    const target = original !== primary.name ? primary : optionalReady() && (!image || optionalVision) ? optional : null;
    if (!target && !turn.review) return;
    const panel = element("section", null, "second-opinion");
    article.append(panel);

    function display() {
      panel.replaceChildren();
      if (turn.review?.answer) {
        const details = element("details");
        details.open = true;
        details.append(element("summary", "Second opinion · " + turn.review.model));
        const result = element("div", null, "body");
        renderAnswer(result, turn.review.answer);
        details.append(result);
        if (turn.review.complete === false) details.append(element("small", "Incomplete second opinion"));
        panel.append(details);
      }
      if (target && !turn.review?.complete) {
        const button = element("button", "Second opinion · " + target.name);
        button.type = "button";
        button.dataset.opinion = "";
        button.title = "Ask this model the original question with the same source passages.";
        button.onclick = run;
        panel.append(button);
      }
    }

    async function run() {
      const position = turns.indexOf(turn);
      if (position < 0) return;
      const controller = begin();
      if (!controller) return;
      const previous = turn.review;
      let answer = "";
      try {
        status("Preparing an independent answer from " + target.name + "…");
        const seed = turn.content || turn.question;
        const system = "Answer the original question independently. Explain the result in plain language. Show the arithmetic for calculations. Use the supplied excerpts and their bracketed source numbers when present.";
        const context = await fitHistory(target.id, system, seed, true, controller.signal, turns.slice(0, position),turn.question);
        const response = await request("/v1/chat/completions", {
          model:target.id, messages:context.messages, stream:true, temperature:0.4,
          top_p:0.85, top_k:20, max_tokens:1600, chat_template_kwargs:{enable_thinking:true}
        }, controller.signal);
        const live = element("p");
        panel.replaceChildren(element("strong","Second opinion · " + target.name), live);
        turn.review = {model:target.name, answer:"", complete:false};
        let savedAt = 0;
        const finish = await streamAnswer(response, chunk => {
          answer += chunk;
          live.textContent = answer;
          turn.review.answer = answer;
          if (performance.now() - savedAt > 900) { savedAt = performance.now(); save(); }
        });
        if (!answer.trim()) throw Error("The model returned an empty second opinion.");
        turn.review.complete = finish !== "length";
        status(turn.review.complete ? "Both answers saved in this chat." : "Second opinion reached its reply limit.");
      } catch (err) {
        if (!answer) {
          if (previous) turn.review = previous;
          else delete turn.review;
        }
        status(controller.signal.aborted ? "Second opinion stopped." : "Second opinion could not finish. " + err.message);
      } finally {
        display();
        end();
        save();
      }
    }
    display();
  };
}
