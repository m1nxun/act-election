import {
  configured, app, db, emulator, doc, collection, getDoc, getDocs, setDoc, deleteDoc, writeBatch, runTransaction,
  serverTimestamp, Timestamp, Bytes, loadSettings, loadPoster, sortCandidates
} from "./db.js";
import { getAuth, connectAuthEmulator, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import { $, h, POSITIONS, setTitle, candidateView, toInput, fromInput, formatDate, errorText } from "./ui.js";
import { candidateForm, posterDoc } from "./form.js";
import { defaults } from "./config.js";

const root = $("#app");
const urls = new Map();      // 접수 번호 -> { stamp, blob, url }
let auth, user, isRoot, settings, tab = "apps";

const note = text => root.replaceChildren(h("p", { class: "notice" }, text));

if (!configured) note("Firebase 설정이 필요합니다");
else {
  auth = getAuth(app);
  if (emulator) connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
  onAuthStateChanged(auth, u => { user = u; enter().catch(e => note(errorText(e))); });
}

async function canRead(...path) {
  try { await getDoc(doc(db, ...path)); return true; }
  catch (e) { if (e.code === "permission-denied") return false; throw e; }
}

function login(message) {
  const msg = h("p", { class: "msg error", role: "alert" }, message || "");
  root.replaceChildren(h("div", { class: "actions" }, h("button", {
    class: "btn primary", type: "button", async onclick() {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: "select_account" });
      try { await signInWithPopup(auth, provider); }
      catch (e) {
        console.error(e);
        if (e.code === "auth/popup-closed-by-user" || e.code === "auth/cancelled-popup-request") return;
        msg.textContent = e.code === "auth/popup-blocked" ? "팝업을 허용한 뒤 다시 눌러 주세요" : `로그인하지 못했습니다 (${e.code})`;
      }
    }
  }, "Google 계정으로 로그인")), h("p", { class: "muted small", style: "margin-top:12px" }, "등록된 관리자 계정만 들어갈 수 있습니다"), msg);
}

async function enter() {
  if (!user) return login();
  isRoot = await canRead("roles", "root");
  if (!isRoot && !(await canRead("settings", "private"))) {
    const email = user.email;
    await signOut(auth);
    return login(`${email} 계정에는 관리자 권한이 없습니다`);
  }
  settings = await loadSettings();
  if (!settings) {              // 첫 로그인 때 초기 일정과 접수 코드 저장
    settings = { ...defaults, deadline: fromInput(defaults.deadline), publishAt: fromInput(defaults.publishAt) };
    const code = Array.from(crypto.getRandomValues(new Uint8Array(6)), b => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[b % 32]).join("");
    const batch = writeBatch(db);
    batch.set(doc(db, "settings", "public"), publicDoc(settings));
    batch.set(doc(db, "settings", "private"), { accessCode: code });
    await batch.commit();
    tab = "settings";
  }
  setTitle(settings.title);
  await draw();
}
const publicDoc = s => ({ title: s.title, notice: s.notice, deadline: Timestamp.fromDate(s.deadline), publishAt: Timestamp.fromDate(s.publishAt) });

async function draw() {
  const body = h("div", {}, h("p", { class: "muted", style: "margin-top:24px" }, "불러오는 중"));
  const names = [["apps", "신청 관리"], ["preview", "공개 화면 미리 보기"], ["settings", "일정과 안내"], ...(isRoot ? [["admins", "관리자 계정"]] : [])];
  root.replaceChildren(
    h("p", { class: "muted small", style: "margin-top:10px" }, `${user.email} `, h("button", { class: "btn mini", type: "button", onclick: () => signOut(auth) }, "로그아웃")),
    h("div", { class: "tabs", style: "margin-top:24px" }, names.map(([k, t]) =>
      h("button", { type: "button", "aria-pressed": String(k === tab), onclick: () => { tab = k; draw(); } }, t))),
    body);
  try { body.replaceChildren(...await { apps: drawApps, preview: drawPreview, settings: drawSettings, admins: drawAdmins }[tab]()); }
  catch (e) { body.replaceChildren(h("p", { class: "msg error" }, errorText(e))); }
}

const publicData = a => ({ name: a.name, position: a.position, slogan: a.slogan, intro: a.intro, pledges: a.pledges, updatedAt: serverTimestamp() });

async function posterOf(a) {
  const stamp = a.updatedAt.toMillis(), hit = urls.get(a.id);
  if (hit?.stamp === stamp) return hit;
  const blob = await loadPoster("applicationPosters", a.id);
  const item = { stamp, blob, url: blob && URL.createObjectURL(blob) };
  urls.set(a.id, item);
  return item;
}

// 화면에서 확인한 내용과 저장된 내용이 같을 때만 승인
async function publish(a, blob) {
  const poster = await posterDoc(blob, Bytes, serverTimestamp());
  await runTransaction(db, async tx => {
    const now = await tx.get(doc(db, "applications", a.id));
    if (!now.exists() || !now.data().updatedAt.isEqual(a.updatedAt))
      throw Object.assign(new Error("stale"), { userMessage: "신청자가 방금 내용을 바꿨습니다. 새로고침해 확인한 뒤 승인해 주세요" });
    tx.update(doc(db, "applications", a.id), { status: "approved" });
    tx.set(doc(db, "candidates", a.publicId), publicData(a));
    tx.set(doc(db, "posters", a.publicId), poster);
  });
}

async function drawApps() {
  const [apps, pub] = await Promise.all([getDocs(collection(db, "applications")), getDocs(collection(db, "candidates"))]);
  const live = new Set(pub.docs.map(d => d.id));
  const list = sortCandidates(apps.docs.map(d => ({ id: d.id, ...d.data() })));
  const msg = h("p", { class: "msg error", role: "alert" });
  const act = (label, fn, cls = "") => h("button", {
    class: `btn mini ${cls}`, type: "button", async onclick(e) {
      e.target.disabled = true;
      try { if (await fn() !== false) return draw(); } catch (err) { msg.textContent = errorText(err); }
      e.target.disabled = false;
    }
  }, label);

  const rows = list.map(a => {
    const ok = a.status === "approved", shown = live.has(a.publicId);
    const img = h("img", { class: "thumb", alt: "" });
    posterOf(a).then(p => { if (p.url) img.src = p.url; }).catch(console.error);
    return h("div", { class: "app" }, img,
      h("div", {},
        h("h2", {}, `${a.name} (${POSITIONS[a.position]})`),
        h("p", { class: `status ${a.status}` }, ok ? "승인됨" : shown ? "신청자가 수정함, 다시 승인 필요 (공개본은 이전 내용)" : "승인 대기"),
        h("p", { class: "small muted" }, `학번 ${a.studentId}, 연락처 ${a.contact}`),
        h("p", { class: "small" }, a.slogan)),
      h("div", { class: "btns" },
        !ok && act("승인", async () => publish(a, (await posterOf(a)).blob), "primary"),
        act("보기 및 수정", () => { edit(a, ok); return false; }),
        shown && act("승인 취소", async () => {
          const batch = writeBatch(db);
          batch.update(doc(db, "applications", a.id), { status: "pending" });
          batch.delete(doc(db, "candidates", a.publicId));
          batch.delete(doc(db, "posters", a.publicId));
          await batch.commit();
        }),
        act("삭제", async () => {
          if (!await ask(`${a.name} 신청을 삭제할까요? 신청 내용과 포스터가 모두 지워지며 되돌릴 수 없습니다`)) return false;
          const batch = writeBatch(db);
          for (const [c, i] of [["applications", a.id], ["applicationPosters", a.id], ["candidates", a.publicId], ["posters", a.publicId]]) batch.delete(doc(db, c, i));
          await batch.commit();
        }, "danger")));
  });
  return [h("p", { class: "muted small", style: "margin-top:20px" }, `신청 ${list.length}건, 승인 ${list.filter(a => a.status === "approved").length}건. 승인한 후보는 ${formatDate(settings.publishAt)}에 자동으로 공개됩니다`),
    msg, h("div", { class: "apps" }, rows.length ? rows : h("p", { class: "muted", style: "padding:24px 0" }, "아직 신청이 없습니다"))];
}

function ask(text) {
  return new Promise(resolve => {
    const d = h("dialog", { class: "edit", onclose: () => { resolve(d.returnValue === "yes"); d.remove(); } },
      h("p", {}, text),
      h("div", { class: "actions" },
        h("button", { class: "btn danger", type: "button", onclick: () => d.close("yes") }, "삭제"),
        h("button", { class: "btn", type: "button", onclick: () => d.close("no") }, "취소")));
    document.body.append(d);
    d.showModal();
  });
}

async function edit(a, approved) {
  const old = await posterOf(a);
  const f = candidateForm(a, old.blob);
  const msg = h("p", { class: "msg error", role: "alert" });
  const save = h("button", { class: "btn primary" }, approved ? "저장하고 공개본에 반영" : "저장");
  const d = h("dialog", { class: "edit", onclose: () => d.remove() },
    h("h2", {}, `${a.name} 신청 수정`),
    h("form", {
      async onsubmit(e) {
        e.preventDefault();
        msg.textContent = "";
        save.disabled = true;
        try {
          const { data, poster } = await f.collect();
          const batch = writeBatch(db), now = serverTimestamp();
          batch.update(doc(db, "applications", a.id), { ...data, updatedAt: now });
          if (poster) batch.set(doc(db, "applicationPosters", a.id), await posterDoc(poster, Bytes, now));
          if (approved) {
            batch.set(doc(db, "candidates", a.publicId), publicData(data));
            if (poster) batch.set(doc(db, "posters", a.publicId), await posterDoc(poster, Bytes, now));
          }
          await batch.commit();
          d.close();
          draw();
        } catch (err) { msg.textContent = errorText(err); save.disabled = false; }
      }
    }, f.el, h("div", { class: "actions" }, save, h("button", { class: "btn", type: "button", onclick: () => d.close() }, "취소")), msg,
      h("section", { class: "preview" }, h("h2", {}, "미리 보기"), f.preview)));
  document.body.append(d);
  d.showModal();
}

async function drawPreview() {
  const s = await getDocs(collection(db, "candidates"));
  const list = sortCandidates(s.docs.map(d => ({ id: d.id, ...d.data() })));
  if (!list.length) return [h("div", { class: "empty-state" }, h("p", {}, "승인한 후보가 없습니다"))];
  const views = await Promise.all(list.map(async c => {
    const b = await loadPoster("posters", c.id);
    return candidateView(c, b && URL.createObjectURL(b));
  }));
  return [h("div", { class: "list", style: "max-width:632px" }, views.flatMap((v, i) => (i ? [h("hr"), v] : [v])))];
}

async function drawSettings() {
  const code = (await getDoc(doc(db, "settings", "private"))).data()?.accessCode || "";
  const field = (label, el, hint) => h("label", { class: "field" }, h("span", { class: "label" }, label), el, hint && h("span", { class: "hint" }, hint));
  const title = h("input", { required: true, maxlength: "60", value: settings.title });
  const deadline = h("input", { type: "datetime-local", required: true, value: toInput(settings.deadline) });
  const publishAt = h("input", { type: "datetime-local", required: true, value: toInput(settings.publishAt) });
  const access = h("input", { required: true, minlength: "4", maxlength: "30", value: code });
  const notice = h("textarea", { maxlength: "1000" });
  notice.value = settings.notice;
  const warn = h("p", { class: "msg error" }), msg = h("p", { class: "msg", role: "status" });
  const check = () => {
    warn.textContent = deadline.value && publishAt.value && publishAt.value < deadline.value
      ? "공개 일시가 접수 마감보다 빠릅니다. 접수 중에 다른 후보의 공약이 보이게 됩니다" : "";
  };
  check();
  return [h("form", {
    style: "max-width:632px", oninput: check, async onsubmit(e) {
      e.preventDefault();
      msg.className = "msg"; msg.textContent = "저장 중";
      try {
        const next = { title: title.value.trim(), notice: notice.value.trim(), deadline: fromInput(deadline.value), publishAt: fromInput(publishAt.value) };
        const batch = writeBatch(db);
        batch.set(doc(db, "settings", "public"), publicDoc(next));
        batch.set(doc(db, "settings", "private"), { accessCode: access.value.trim() });
        await batch.commit();
        settings = next;
        setTitle(next.title);
        msg.className = "msg ok"; msg.textContent = "저장했습니다";
      } catch (err) { msg.className = "msg error"; msg.textContent = errorText(err); }
    }
  },
    field("선거 제목", title),
    h("div", { class: "row" }, field("접수 마감 일시", deadline, "한국 시간"), field("후보 공개 일시", publishAt, "한국 시간")), warn,
    field("동아리 접수 코드", access, "부원에게만 알려 주세요. 신청할 때 이 코드가 필요합니다"),
    field("안내 문구 (선택)", notice, "메인 페이지 위쪽에 표시됩니다"),
    h("div", { class: "actions" }, h("button", { class: "btn primary" }, "저장")), msg)];
}

async function drawAdmins() {
  const s = await getDocs(collection(db, "admins"));
  const box = h("input", { type: "email", required: true, placeholder: "name@dshs.kr", "aria-label": "추가할 이메일" });
  const msg = h("p", { class: "msg error", role: "alert" });
  const run = async fn => { try { await fn(); await draw(); } catch (e) { msg.textContent = errorText(e); } };
  return [h("div", { style: "max-width:632px" },
    h("ul", { class: "admins" },
      h("li", {}, user.email, h("span", { class: "muted small" }, "최상위 관리자")),
      s.docs.map(d => h("li", {}, d.id, h("button", { class: "btn mini danger", type: "button", onclick: () => run(() => deleteDoc(d.ref)) }, "권한 삭제")))),
    h("form", { class: "inline", onsubmit: e => { e.preventDefault(); run(() => setDoc(doc(db, "admins", box.value.trim().toLowerCase()), { addedAt: serverTimestamp() })); } },
      box, h("button", { class: "btn primary" }, "관리자 추가")), msg,
    h("p", { class: "muted small", style: "margin-top:16px" }, "추가한 관리자는 신청 승인, 내용 수정, 일정 변경을 할 수 있습니다. 관리자 추가와 삭제는 최상위 관리자만 할 수 있습니다"))];
}
