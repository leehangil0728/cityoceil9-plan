/* 시티오씨엘9단지 Safety Work Plan — 현장 설정 파일 (이 파일만 고칩니다. 설치_안내.md 참고)
   firebase 값이 비어 있으면 '시험 모드'로 열리고, 모든 내용은 이 기기에만 저장됩니다. */
window.PLAN_CONFIG = {
  appName: '시티오씨엘9단지 Safety Work Plan',
  siteName: '시티오씨엘 9단지(공동3블록)',

  /* Firebase 콘솔 → 프로젝트 설정 → 내 앱(웹) → firebaseConfig 붙여넣기 (이 플랫폼 전용 프로젝트) */
  firebase: {
    apiKey: 'AIzaSyDpUeJ7ssI4u3XAEmLphVt15QqIs_Ukobo',
    authDomain: 'dlgksrlf0728.firebaseapp.com',
    databaseURL: 'https://dlgksrlf0728-default-rtdb.asia-southeast1.firebasedatabase.app',
    projectId: 'dlgksrlf0728',
    storageBucket: 'dlgksrlf0728.firebasestorage.app',
    messagingSenderId: '233813653392',
    appId: '1:233813653392:web:9c886fb04af593b9e32515',
  },

  /* 휴대폰 알림 — 둘 다 채워야 ‘알림 켜기’가 나타남
     vapidKey: Firebase 콘솔 → 프로젝트 설정 → 클라우드 메시징 → 웹 푸시 인증서 · pushUrl: 알림서버(Apps Script) 웹 앱 주소 */
  vapidKey: 'BA5GWXHEjqMC0TM80Zo1N0DpweHdcZrARXUsm1yBjg2dTzKvIvTeTvWWVA9VqmxKvks_LHlpSBijlSjkwUCR2tw',
  pushUrl: 'https://script.google.com/macros/s/AKfycbxW0RFFbhxNgFlMoJZegjf41jpURbM9DdYNoWuiKFlyxfydRzJPEkOO5PueUWlukG-xFw/exec',

  /* 고위험작업을 올릴 시티오씨엘 현장 공조 사이트(ocl-mutual-aid) — 공조 사이트 config.js 와 같은 값. 지우면 연결 기능이 꺼짐 */
  gongjo: {
    domain: 'ocl789.app',
    firebase: {
      apiKey: 'AIzaSyBKQ9LECMqz_A5J6ZnK-hU5m5HHDsH8n-k',
      authDomain: 'ocl-mutual-aid.firebaseapp.com',
      databaseURL: 'https://ocl-mutual-aid-default-rtdb.asia-southeast1.firebasedatabase.app',
      projectId: 'ocl-mutual-aid',
      appId: '1:323632824268:web:e2786933eada19bb586769',
    },
  },

  /* 로그인 계정용 내부 주소. database.rules.json 안의 'sos9.app' 과 같아야 합니다. 바꾸지 마세요. */
  emailDomain: 'sos9.app',

  /* 처음 관리자 화면에서 한 번에 등록할 수 있는 협력업체 목록 (이후엔 관리자 화면 → 계정 관리) */
  companies: ['건영디엔씨(주)', '유진개발㈜', '삼광씨앤비(주)', '(주)설미', '㈜삼우이앤아이', '개일건설㈜', '(주)영풍건설'],

  /* 당사 담당자 목록 (참고용) */
  supervisorsHDC: ['김원규(토목)', '석용근(건축)', '윤경수(건축)', '정주현(건축)', '조민혁(전기)'],
  safetyManagersHDC: ['김봉성(안전)', '이석현(안전)', '이영희(안전)', '이준규(안전)', '이한길(보건)', '정헌재(안전)', '조영민(안전)'],

  workTypes: ['골조', '토목', '철근', '거푸집', '비계', '양중', '마감', '설비', '전기'],

  /* 배치도(map.jpg) 위 구역 — x, y, w, h 는 그림 크기 대비 % */
  zones: [
    { n: '토목부지', x: 0.5, y: 0.5, w: 99, h: 99 },
    { n: '901동', x: 8.7, y: 72.6, w: 20.7, h: 21.8 }, { n: '902동', x: 35.7, y: 62.4, w: 20.3, h: 20.9 },
    { n: '903동', x: 62.3, y: 77.5, w: 18.7, h: 18.3 }, { n: '904동', x: 63.7, y: 50.4, w: 20.7, h: 20.9 },
    { n: '905동', x: 7.7, y: 45.5, w: 20.7, h: 20.5 }, { n: '906동', x: 9.7, y: 1.8, w: 21.3, h: 21.8 },
    { n: '907동', x: 34, y: 3.6, w: 18.3, h: 19.6 }, { n: '908동', x: 54, y: 6.7, w: 17.7, h: 20 },
    { n: '909동', x: 73, y: 5.8, w: 22.7, h: 19.6 },
  ],
};
