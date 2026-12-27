export const POSITIONS = { both: "회장 & 부회장", president: "회장", vice: "부회장" };
export const $ = s => document.querySelector(s);

export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "class") el.className = v;
    else if (k in el && typeof v !== "string") el[k] = v;
    else el.setAttribute(k, v);
  }
  el.append(...kids.flat().filter(k => k != null && k !== false));
  return el;
}

const KST = "Asia/Seoul";
const parts = d => Object.fromEntries(new Intl.DateTimeFormat("ko-KR", {
  timeZone: KST, year: "numeric", month: "numeric", day: "numeric", weekday: "short",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23"
}).formatToParts(d).map(p => [p.type, p.value]));

// 0시 정각은 날짜 혼동을 막기 위해 전날 밤 12시로 표시
export function formatDate(d) {
  let p = parts(d);
  if (+p.hour === 0 && +p.minute === 0) {
    p = parts(new Date(d - 1));
    return `${p.month}월 ${p.day}일(${p.weekday}) 밤 12시`;
  }
  const hour = +p.hour, h12 = hour % 12 || 12;
  return `${p.month}월 ${p.day}일(${p.weekday}) ${hour < 12 ? "오전" : "오후"} ${h12}시${+p.minute ? ` ${+p.minute}분` : ""}`;
}
export const toInput = d => new Date(+d + 9 * 3600e3).toISOString().slice(0, 16);
export const fromInput = v => new Date(v + ":00+09:00");

export function setTitle(title) {
  document.querySelectorAll("[data-title]").forEach(e => { e.textContent = title; });
}
export function showSchedule(el, s) {
  const open = Date.now() < +s.deadline;
  el.replaceChildren(
    h("dt", {}, "접수 상태"), h("dd", {}, open ? "접수 중" : "접수 마감"),
    h("dt", {}, "접수 마감"), h("dd", {}, formatDate(s.deadline)),
    h("dt", {}, "후보 공개"), h("dd", {}, formatDate(s.publishAt))
  );
}

export function candidateView(c, posterUrl) {
  const pledges = (c.pledges || []).filter(Boolean);
  return h("article", { class: "candidate" },
    posterBox(posterUrl, c.name),
    h("div", {},
      h("div", { class: "who" },
        h("div", { class: "no" }, c.no ? `후보${c.no}` : "후보"),
        h("h2", {}, `${c.name || "이름"} (${POSITIONS[c.position] || "출마 직책"})`)),
      c.slogan && h("p", { class: "slogan" }, c.slogan),
      c.intro && h("p", { class: "intro" }, c.intro),
      pledges.length > 0 && h("div", { class: "pledges" },
        h("h3", {}, "공약"), h("ol", {}, pledges.map(t => h("li", {}, t))))));
}
export function posterBox(url, name) {
  if (!url) return h("div", { class: "poster empty" }, "포스터");
  return h("button", { class: "poster", type: "button", "aria-label": `${name || "후보"} 포스터 크게 보기`, onclick: () => zoom(url, name) },
    h("img", { src: url, alt: `${name || "후보"} 포스터` }));
}
function zoom(url, name) {
  const d = h("dialog", { class: "zoom", "aria-label": "포스터 크게 보기", onclick: () => d.close(), onclose: () => d.remove() },
    h("img", { src: url, alt: `${name || "후보"} 포스터` }),
    h("button", { class: "btn", type: "button" }, "닫기"));
  document.body.append(d);
  d.showModal();
}

export function errorText(e) {
  console.error(e);
  if (e.code === "permission-denied") return "권한이 없거나 접수 기간이 아닙니다";
  if (e.code === "resource-exhausted") return "오늘 사용량을 넘었습니다. 관리자에게 알려 주세요";
  if (e.userMessage) return e.userMessage;
  return "서버에 연결하지 못했습니다. 인터넷 연결을 확인하고 다시 시도해 주세요";
}
