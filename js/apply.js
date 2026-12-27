import { configured, db, doc, getDoc, writeBatch, serverTimestamp, Bytes, loadSettings, loadPoster } from "./db.js";
import { $, h, setTitle, showSchedule, formatDate, errorText } from "./ui.js";
import { candidateForm, posterDoc } from "./form.js";

const root = $("#app");
const ABC = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";   // 헷갈리는 I, O, 0, 1 제외
const randomId = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => ABC[b % 32]).join("");
const pretty = id => id.match(/.{4}/g).join("-");
const clean = v => v.toUpperCase().replace(/[^A-Z0-9]/g, "");
let settings;

function closed() {
  root.replaceChildren(h("div", { class: "empty-state" }, h("p", {}, "접수가 마감되었습니다"),
    h("p", { class: "muted small" }, "수정이 필요하면 선거 관리자에게 문의해 주세요")));
}

function start() {
  const box = h("input", { "aria-label": "접수 번호", placeholder: "XXXX-XXXX-XXXX-XXXX", required: true, autocomplete: "off" });
  const msg = h("p", { class: "msg error", role: "alert" });
  const lookup = h("form", {
    style: "margin-top:12px", async onsubmit(e) {
      e.preventDefault();
      msg.textContent = "";
      try { await openEdit(clean(box.value)); } catch (err) { msg.textContent = errorText(err); }
    }
  }, h("div", { class: "inline" }, box, h("button", { class: "btn" }, "불러오기")), msg);
  root.replaceChildren(
    h("details", { style: "margin-top:24px" }, h("summary", {}, "이미 신청했다면 접수 번호로 수정하기"), lookup),
    form());
}

async function openEdit(id) {
  const missing = Object.assign(new Error(), { userMessage: "접수 번호를 찾을 수 없습니다" });
  if (!/^[A-Z0-9]{16}$/.test(id)) throw missing;
  const s = await getDoc(doc(db, "applications", id));
  if (!s.exists()) throw missing;
  const poster = await loadPoster("applicationPosters", id);
  root.replaceChildren(h("p", { class: "notice" }, `접수 번호 ${pretty(id)} 신청을 수정합니다. 저장하면 관리자 승인을 다시 받습니다`), form(id, s.data(), poster));
}

function form(id, old, oldPoster) {
  const f = candidateForm(old, oldPoster);
  const code = h("input", { required: true, maxlength: "30", autocomplete: "off" });
  const consent = h("input", { type: "checkbox", required: true });
  const msg = h("p", { class: "msg error", role: "alert" });
  const submit = h("button", { class: "btn primary" }, id ? "수정 내용 저장" : "출마 신청");
  return h("form", {
    async onsubmit(e) {
      e.preventDefault();
      msg.textContent = "";
      submit.disabled = true;
      submit.textContent = "보내는 중";
      try {
        const { data, poster } = await f.collect();
        const receipt = id || randomId(16), now = serverTimestamp(), batch = writeBatch(db);
        batch.set(doc(db, "applications", receipt), {
          ...data, consent: true, status: "pending", updatedAt: now,
          accessCode: old?.accessCode || code.value.trim(),
          publicId: old?.publicId || randomId(12), createdAt: old?.createdAt || now
        });
        if (poster) batch.set(doc(db, "applicationPosters", receipt), await posterDoc(poster, Bytes, now));
        await batch.commit();
        done(receipt, Boolean(id));
      } catch (err) {
        msg.textContent = err.code === "permission-denied"
          ? (Date.now() >= +settings.deadline ? "접수가 마감되었습니다" : id ? "저장할 수 없습니다. 입력 내용을 확인해 주세요" : "동아리 접수 코드가 맞는지 확인해 주세요")
          : errorText(err);
        submit.disabled = false;
        submit.textContent = id ? "수정 내용 저장" : "출마 신청";
      }
    }
  }, f.el,
    h("fieldset", {}, h("legend", {}, "동의 및 제출"),
      h("div", { class: "terms" }, h("ul", {},
        h("li", {}, "수집 항목: 이름, 학번, 연락처, 출마 내용, 포스터"),
        h("li", {}, "이용 목적: A.C.T.(KE) 회장·부회장 선거 운영"),
        h("li", {}, "공개 범위: 이름, 출마 직책, 각오, 소개, 공약, 포스터는 사이트 주소를 아는 누구나 볼 수 있습니다"),
        h("li", {}, "보관 기간: 선거가 끝나면 관리자가 삭제합니다"),
        h("li", {}, "동의하지 않을 수 있으며, 이 경우 온라인 신청은 할 수 없습니다"))),
      h("label", { class: "check" }, consent, "개인정보 수집과 공개 범위에 동의합니다"),
      !id && h("label", { class: "field" }, h("span", { class: "label" }, "동아리 접수 코드"), code, h("span", { class: "hint" }, "동아리 공지에서 확인할 수 있습니다"))),
    submit, msg,
    h("section", { class: "preview" }, h("h2", {}, "미리 보기"),
      h("p", { class: "muted small" }, "후보 번호는 공개할 때 이름 가나다순으로 정해집니다"), f.preview));
}

function done(id, edited) {
  const copy = h("button", {
    class: "btn", type: "button", async onclick() {
      try { await navigator.clipboard.writeText(pretty(id)); copy.textContent = "복사했습니다"; } catch { copy.textContent = "번호를 직접 선택해 복사해 주세요"; }
    }
  }, "접수 번호 복사");
  root.replaceChildren(h("div", { class: "receipt" },
    h("h2", {}, edited ? "수정 내용을 저장했습니다" : "출마 신청을 접수했습니다"),
    h("p", { style: "margin-top:16px" }, "접수 번호"), h("code", {}, pretty(id)), copy,
    h("p", { style: "margin-top:16px" }, `${formatDate(settings.deadline)}까지 이 번호로 내용을 수정할 수 있습니다. 번호를 아는 사람은 신청 내용을 보고 고칠 수 있으니 공유하지 마세요`)),
    h("div", { class: "actions" }, h("a", { class: "btn", href: "./" }, "메인 페이지로 이동")));
  scrollTo(0, 0);
}

try {
  settings = await loadSettings();
  if (!settings) root.replaceChildren(h("p", { class: "notice" }, configured ? "선거 일정을 준비하고 있습니다" : "Firebase 설정이 필요합니다"));
  else {
    setTitle(settings.title);
    showSchedule($("#props"), settings);
    Date.now() < +settings.deadline ? start() : closed();
  }
} catch (e) { root.replaceChildren(h("p", { class: "msg error" }, errorText(e))); }
