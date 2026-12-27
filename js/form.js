import { h, POSITIONS, candidateView } from "./ui.js";

const MAX_BYTES = 900000;

function fail(message) { return Object.assign(new Error(message), { userMessage: message }); }

// 포스터를 긴 변 2000px 이하 JPEG로 바꾸고 저장 한도에 맞춤
export async function compressPoster(file) {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) throw fail("포스터는 JPG, PNG, WEBP 파일만 올릴 수 있습니다");
  let bmp;
  try { bmp = await createImageBitmap(file); } catch { throw fail("이미지를 열 수 없습니다. 다른 파일로 시도해 주세요"); }
  for (const side of [2000, 1700, 1400, 1100]) {
    const scale = Math.min(1, side / Math.max(bmp.width, bmp.height));
    const canvas = h("canvas", { width: Math.round(bmp.width * scale), height: Math.round(bmp.height * scale) });
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    for (const q of [0.9, 0.82, 0.74]) {
      const blob = await new Promise(r => canvas.toBlob(r, "image/jpeg", q));
      if (blob && blob.size <= MAX_BYTES) return blob;
    }
  }
  throw fail("포스터 용량을 줄이지 못했습니다. 더 작은 이미지로 올려 주세요");
}

function field(label, input, hint) {
  return h("label", { class: "field" }, h("span", { class: "label" }, label), input, hint && h("span", { class: "hint" }, hint));
}

// 신청 페이지와 관리자 수정 창이 함께 쓰는 입력 양식
export function candidateForm(initial = {}, initialPoster = null) {
  let poster = null, posterUrl = initialPoster ? URL.createObjectURL(initialPoster) : null, busy = null;
  const preview = h("div");
  const input = (name, attrs) => h("input", { name, value: initial[name] || "", ...attrs });

  const studentId = input("studentId", { inputmode: "numeric", pattern: "[0-9]{5}", maxlength: "5", required: true, placeholder: "20101", title: "숫자 5자리" });
  const name = input("name", { maxlength: "20", required: true, autocomplete: "name" });
  const contact = input("contact", { maxlength: "60", required: true });
  const slogan = input("slogan", { maxlength: "100", required: true });
  const intro = h("textarea", { name: "intro", maxlength: "2000" });
  intro.value = initial.intro || "";
  const radios = Object.entries(POSITIONS).map(([v, t]) =>
    h("label", {}, h("input", { type: "radio", name: "position", value: v, required: true, checked: (initial.position || "") === v }), t));

  const rows = h("div");
  const add = h("button", { type: "button", class: "btn mini", onclick: () => { addRow("").focus(); refresh(); } }, "공약 추가");
  function renumber() {
    const all = [...rows.children];
    all.forEach((r, i) => {
      r.querySelector(".n").textContent = i + 1;
      r.querySelector("input").setAttribute("aria-label", `공약 ${i + 1}`);
      r.querySelector("button").disabled = all.length === 1;
    });
    add.disabled = all.length >= 10;
  }
  function addRow(value) {
    const box = h("input", { maxlength: "300", required: true, value });
    const row = h("div", { class: "pledge-row" }, h("span", { class: "n" }), box,
      h("button", { type: "button", class: "btn mini", onclick: () => { row.remove(); renumber(); refresh(); } }, "삭제"));
    rows.append(row);
    renumber();
    return box;
  }
  (initial.pledges?.length ? initial.pledges : [""]).forEach(addRow);

  const posterMsg = h("span", { class: "hint" }, "JPG, PNG, WEBP. 큰 이미지는 자동으로 줄여서 저장합니다");
  const file = h("input", { type: "file", accept: "image/jpeg,image/png,image/webp", required: !initialPoster });
  file.addEventListener("change", () => {
    const f = file.files[0];
    if (!f) return;
    file.setCustomValidity("");
    posterMsg.textContent = "이미지 처리 중";
    busy = compressPoster(f).then(blob => {
      poster = blob;
      posterUrl = URL.createObjectURL(blob);
      posterMsg.textContent = `준비 완료 (${Math.round(blob.size / 1024)}KB)`;
      refresh();
    }).catch(e => { posterMsg.textContent = e.userMessage || "이미지를 처리하지 못했습니다"; file.value = ""; })
      .finally(() => { busy = null; });
  });

  function values() {
    return {
      studentId: studentId.value.trim(), name: name.value.trim(), contact: contact.value.trim(),
      position: radios.map(r => r.firstChild).find(r => r.checked)?.value || "",
      slogan: slogan.value.trim(), intro: intro.value.trim(),
      pledges: [...rows.querySelectorAll("input")].map(i => i.value.trim())
    };
  }
  function refresh() { preview.replaceChildren(candidateView(values(), posterUrl)); }

  const el = h("div", { oninput: refresh },
    h("fieldset", {}, h("legend", {}, "신청자 정보"),
      h("div", { class: "row" }, field("이름", name), field("학번", studentId, "숫자 5자리, 관리자만 확인")),
      field("연락처", contact, "전화번호 또는 이메일, 관리자만 확인")),
    h("fieldset", {}, h("legend", {}, "공개되는 내용"),
      h("div", { class: "field", role: "radiogroup", "aria-label": "출마 직책" }, h("span", { class: "label" }, "출마 직책"), h("div", { class: "choices" }, radios)),
      field("한 줄 각오", slogan, "100자 이내"),
      field("소개 글 (선택)", intro, "2000자 이내"),
      h("div", { class: "field" }, h("span", { class: "label" }, "공약"), rows, add),
      h("div", { class: "field" }, h("label", {}, h("span", { class: "label" }, initialPoster ? "포스터 교체 (선택)" : "포스터"), file), posterMsg)));
  refresh();
  return {
    el, preview, values,
    async collect() {
      if (busy) await busy;
      const v = values();
      for (const [k, label] of [["name", "이름"], ["contact", "연락처"], ["slogan", "한 줄 각오"]])
        if (!v[k]) throw fail(`${label}을(를) 입력해 주세요`);
      if (v.pledges.some(p => !p)) throw fail("빈 공약을 채우거나 삭제해 주세요");
      if (!poster && !initialPoster) throw fail("포스터를 올려 주세요");
      return { data: v, poster };
    }
  };
}
export async function posterDoc(blob, Bytes, updatedAt) {
  return { data: Bytes.fromUint8Array(new Uint8Array(await blob.arrayBuffer())), updatedAt };
}
