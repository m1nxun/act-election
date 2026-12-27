// Firebase 콘솔 > 프로젝트 설정 > 내 앱에서 복사한 값
// 이 값은 공개되어도 되는 식별자이며, 접근 제한은 firestore.rules가 담당합니다
export const firebaseConfig = {
  apiKey: "AIzaSyDZKBrNAUWoBg5kDUMxJ5WBm0Y7wrYyr44",
  authDomain: "act-election.firebaseapp.com",
  projectId: "act-election",
  appId: "1:494717711491:web:5d897314dc1384b2c157b6"
};

// 관리자 페이지에 처음 로그인할 때 저장되는 초기값 (이후에는 관리자 페이지에서 변경)
export const defaults = {
  title: "2027년도 A.C.T.(KE) 회장·부회장 선거",
  deadline: "2026-12-30T00:00",
  publishAt: "2026-12-30T09:00",
  notice: ""
};
