import { configured, loadSettings, loadCandidates, loadPoster } from "./db.js";
import { $, h, setTitle, showSchedule, candidateView, posterBox, formatDate, errorText } from "./ui.js";

const board = $("#board");
let settings;

function empty(...kids) { board.replaceChildren(h("div", { class: "empty-state" }, ...kids)); }

function drawTop() {
  showSchedule($("#props"), settings);
  const open = Date.now() < +settings.deadline;
  $("#actions").replaceChildren(
    open ? h("a", { class: "btn primary", href: "apply.html" }, "출마 신청")
         : h("button", { class: "btn", disabled: true }, "접수가 마감되었습니다"));
  if (open) at(settings.deadline, drawTop);
}
// setTimeout 한도를 넘는 긴 대기도 처리
function at(date, fn) {
  const wait = +date - Date.now();
  setTimeout(() => (Date.now() >= +date ? fn() : at(date, fn)), Math.min(Math.max(wait, 0) + 300, 2 ** 31 - 1));
}

function countdown() {
  const time = h("p", { class: "time" });
  empty(h("p", {}, `후보와 공약은 ${formatDate(settings.publishAt)}에 한 번에 공개됩니다`), time);
  const tick = () => {
    const s = Math.ceil((+settings.publishAt - Date.now()) / 1000);
    if (s <= 0) { clearInterval(timer); showCandidates(); return; }
    const d = Math.floor(s / 86400), two = n => String(n).padStart(2, "0");
    time.textContent = `${d ? d + "일 " : ""}${two(Math.floor(s / 3600) % 24)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`;
  };
  const timer = setInterval(tick, 1000);
  tick();
}

async function showCandidates() {
  let list;
  try { list = await loadCandidates(); }
  catch (e) {
    if (e.code === "permission-denied") {   // 기기 시계가 서버보다 빠른 경우
      empty(h("p", {}, "곧 공개됩니다"));
      setTimeout(showCandidates, 10000);
    } else empty(h("p", {}, errorText(e)));
    return;
  }
  if (!list.length) return empty(h("p", {}, "등록된 후보가 없습니다"));

  const items = list.map(c => ({ c, el: candidateView(c) }));
  const wrap = h("div", { class: "list" });
  const tabs = h("div", { class: "tabs", role: "group", "aria-label": "출마 직책" });
  const draw = key => {
    tabs.replaceChildren(...[["all", "전체"], ["president", "회장"], ["vice", "부회장"]].map(([k, label]) =>
      h("button", { type: "button", "aria-pressed": String(k === key), onclick: () => draw(k) }, label)));
    const shown = items.filter(({ c }) => key === "all" || c.position === "both" || c.position === key);
    wrap.replaceChildren(...shown.flatMap(({ el }, i) => (i ? [h("hr"), el] : [el])));
    if (!shown.length) wrap.append(h("p", { class: "muted" }, "해당 직책의 후보가 없습니다"));
  };
  draw("all");
  board.replaceChildren(tabs, wrap);
  for (const { c, el } of items) {
    loadPoster("posters", c.id)
      .then(b => b && el.querySelector(".poster").replaceWith(posterBox(URL.createObjectURL(b), c.name)))
      .catch(e => { el.querySelector(".poster").textContent = "포스터를 불러오지 못했습니다"; console.error(e); });
  }
}

try {
  settings = await loadSettings();
  if (!settings) empty(h("p", {}, configured ? "선거 일정을 준비하고 있습니다" : "Firebase 설정이 필요합니다"));
  else {
    document.title = settings.title;
    setTitle(settings.title);
    if (settings.notice) { $("#notice").textContent = settings.notice; $("#notice").hidden = false; }
    drawTop();
    Date.now() < +settings.publishAt ? countdown() : showCandidates();
  }
} catch (e) { empty(h("p", {}, errorText(e))); }
