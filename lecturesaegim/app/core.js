/* 강의새김 core logic — pure functions, also loadable from Node for tests */
(function (global) {
'use strict';

/* ---------- Fonts ---------- */
// Bundled 24: subset woff2 in assets/fonts (KS X 1001 2,350 syllables + basic symbols)
var BUNDLED_FONTS = [
  {id:'pretendard',name:'프리텐다드',cat:'깔끔한 본문',file:'pretendard.woff2',family:'LS-Pretendard',src:'프리텐다드 (OFL)'},
  {id:'nanum-gothic',name:'나눔고딕',cat:'깔끔한 본문',file:'nanum-gothic.woff2',family:'LS-NanumGothic',src:'네이버 나눔글꼴 (OFL)'},
  {id:'gowun-dodum',name:'고운돋움',cat:'깔끔한 본문',file:'gowun-dodum.woff2',family:'LS-GowunDodum',src:'Google Fonts (OFL)'},
  {id:'ibm-plex-sans-kr',name:'IBM Plex Sans KR',cat:'깔끔한 본문',file:'ibm-plex-sans-kr.woff2',family:'LS-IBMPlex',src:'Google Fonts (OFL)'},
  {id:'nanum-square-round',name:'나눔스퀘어라운드',cat:'깔끔한 본문',file:'nanum-square-round.woff2',family:'LS-NanumSquareRound',src:'네이버 나눔글꼴 (OFL)'},
  {id:'jeju-gothic',name:'제주고딕',cat:'깔끔한 본문',file:'jeju-gothic.woff2',family:'LS-JejuGothic',src:'제주서체 (OFL)'},
  {id:'nanum-myeongjo',name:'나눔명조',cat:'서재 같은 명조',file:'nanum-myeongjo.woff2',family:'LS-NanumMyeongjo',src:'네이버 나눔글꼴 (OFL)'},
  {id:'gowun-batang',name:'고운바탕',cat:'서재 같은 명조',file:'gowun-batang.woff2',family:'LS-GowunBatang',src:'Google Fonts (OFL)'},
  {id:'song-myung',name:'송명',cat:'서재 같은 명조',file:'song-myung.woff2',family:'LS-SongMyung',src:'Google Fonts (OFL)'},
  {id:'jeju-myeongjo',name:'제주명조',cat:'서재 같은 명조',file:'jeju-myeongjo.woff2',family:'LS-JejuMyeongjo',src:'제주서체 (OFL)'},
  {id:'ridi-batang',name:'리디바탕',cat:'서재 같은 명조',file:'ridi-batang.woff2',family:'LS-RIDIBatang',src:'리디 (OFL)'},
  {id:'nanum-pen',name:'나눔손글씨 펜',cat:'감성 손글씨',file:'nanum-pen.woff2',family:'LS-NanumPen',src:'네이버 나눔글꼴 (OFL)'},
  {id:'nanum-brush',name:'나눔손글씨 붓',cat:'감성 손글씨',file:'nanum-brush.woff2',family:'LS-NanumBrush',src:'네이버 나눔글꼴 (OFL)'},
  {id:'gamja-flower',name:'감자꽃',cat:'감성 손글씨',file:'gamja-flower.woff2',family:'LS-GamjaFlower',src:'Google Fonts (OFL)'},
  {id:'hi-melody',name:'하이멜로디',cat:'감성 손글씨',file:'hi-melody.woff2',family:'LS-HiMelody',src:'Google Fonts (OFL)'},
  {id:'gaegu',name:'개구',cat:'감성 손글씨',file:'gaegu.woff2',family:'LS-Gaegu',src:'Google Fonts (OFL)'},
  {id:'poor-story',name:'푸어스토리',cat:'감성 손글씨',file:'poor-story.woff2',family:'LS-PoorStory',src:'Google Fonts (OFL)'},
  {id:'single-day',name:'싱글데이',cat:'감성 손글씨',file:'single-day.woff2',family:'LS-SingleDay',src:'Google Fonts (OFL)'},
  {id:'yeon-sung',name:'연성',cat:'감성 손글씨',file:'yeon-sung.woff2',family:'LS-YeonSung',src:'우아한형제들 (OFL, Google Fonts)'},
  {id:'jua',name:'주아',cat:'둥글고 귀여운',file:'jua.woff2',family:'LS-Jua',src:'우아한형제들 (OFL, Google Fonts)'},
  {id:'dongle',name:'동글',cat:'둥글고 귀여운',file:'dongle.woff2',family:'LS-Dongle',src:'Google Fonts (OFL)'},
  {id:'do-hyeon',name:'도현',cat:'둥글고 귀여운',file:'do-hyeon.woff2',family:'LS-DoHyeon',src:'우아한형제들 (OFL, Google Fonts)'},
  {id:'cute-font',name:'큐트폰트',cat:'둥글고 귀여운',file:'cute-font.woff2',family:'LS-CuteFont',src:'Google Fonts (OFL)'},
  {id:'kirang-haerang',name:'기랑해랑',cat:'둥글고 귀여운',file:'kirang-haerang.woff2',family:'LS-KirangHaerang',src:'우아한형제들 (OFL, Google Fonts)'}
];
function noonnu(pkg){return 'https://cdn.jsdelivr.net/npm/@noonnu/'+pkg+'@0.1.0/index.css';}
function gfont(path){return 'https://github.com/google/fonts/raw/main/ofl/'+path;}
// Downloadable 36: URLs verified 2026-12-27 (HTTP 200 + font file). kind css = parse woff from css.
var DOWNLOAD_FONTS = [
  {id:'dl-bohyun',name:'온글잎 보현체',cat:'온글잎 손글씨',url:noonnu('bohyun'),kind:'css',family:'DL-Bohyun',src:'온글잎 샘플 폰트 (번들 허용)'},
  {id:'dl-sukyung',name:'온글잎 석영체',cat:'온글잎 손글씨',url:noonnu('sukyung'),kind:'css',family:'DL-Sukyung',src:'온글잎 샘플 폰트 (번들 허용)'},
  {id:'dl-yoonwoo',name:'온글잎 윤우체',cat:'온글잎 손글씨',url:noonnu('yoonwoo'),kind:'css',family:'DL-Yoonwoo',src:'온글잎 샘플 폰트 (번들 허용)'},
  {id:'dl-gyungyoung',name:'온글잎 경영체',cat:'온글잎 손글씨',url:noonnu('gyungyoung'),kind:'css',family:'DL-Gyungyoung',src:'온글잎 샘플 폰트 (번들 허용)'},
  {id:'dl-hyejun',name:'나눔손글씨 혜준체',cat:'나눔손글씨',url:noonnu('hyejun'),kind:'css',family:'DL-Hyejun',src:'네이버 클로바 나눔손글씨 (OFL)'},
  {id:'dl-handletter',name:'나눔손글씨 손편지체',cat:'나눔손글씨',url:noonnu('handletter'),kind:'css',family:'DL-Handletter',src:'네이버 클로바 나눔손글씨 (OFL)'},
  {id:'dl-rose',name:'나눔손글씨 장미체',cat:'나눔손글씨',url:noonnu('rose'),kind:'css',family:'DL-Rose',src:'네이버 클로바 나눔손글씨 (OFL)'},
  {id:'dl-haram',name:'나눔손글씨 하람체',cat:'나눔손글씨',url:noonnu('haram'),kind:'css',family:'DL-Haram',src:'네이버 클로바 나눔손글씨 (OFL)'},
  {id:'dl-amsterdam',name:'나눔손글씨 암스테르담',cat:'나눔손글씨',url:noonnu('amsterdam'),kind:'css',family:'DL-Amsterdam',src:'네이버 클로바 나눔손글씨 (OFL)'},
  {id:'dl-daheng',name:'나눔손글씨 다행체',cat:'나눔손글씨',url:noonnu('daheng'),kind:'css',family:'DL-Daheng',src:'네이버 클로바 나눔손글씨 (OFL)'},
  {id:'dl-jayoo',name:'나눔손글씨 자유',cat:'나눔손글씨',url:noonnu('jayoo'),kind:'css',family:'DL-Jayoo',src:'네이버 클로바 나눔손글씨 (OFL)'},
  {id:'dl-parkgyunga',name:'나눔손글씨 박경아체',cat:'나눔손글씨',url:noonnu('parkgyunga'),kind:'css',family:'DL-Parkgyunga',src:'네이버 클로바 나눔손글씨 (OFL)'},
  {id:'dl-wild',name:'나눔손글씨 와일드',cat:'나눔손글씨',url:noonnu('wild'),kind:'css',family:'DL-Wild',src:'네이버 클로바 나눔손글씨 (OFL)'},
  {id:'dl-geumeunbohwa',name:'나눔손글씨 금은보화',cat:'나눔손글씨',url:noonnu('geumeunbohwa'),kind:'css',family:'DL-Geumeunbohwa',src:'네이버 클로바 나눔손글씨 (OFL)'},
  {id:'dl-mongdol',name:'나눔손글씨 몽돌',cat:'나눔손글씨',url:noonnu('mongdol'),kind:'css',family:'DL-Mongdol',src:'네이버 클로바 나눔손글씨 (OFL)'},
  {id:'dl-kalguksu',name:'나눔손글씨 칼국수',cat:'나눔손글씨',url:noonnu('kalguksu'),kind:'css',family:'DL-Kalguksu',src:'네이버 클로바 나눔손글씨 (OFL)'},
  {id:'dl-dosuguan',name:'나눔손글씨 도서관체',cat:'나눔손글씨',url:noonnu('dosuguan'),kind:'css',family:'DL-Dosuguan',src:'네이버 클로바 나눔손글씨 (OFL)'},
  {id:'dl-mingyung',name:'나눔손글씨 예쁜민경체',cat:'나눔손글씨',url:noonnu('mingyung'),kind:'css',family:'DL-Mingyung',src:'네이버 클로바 나눔손글씨 (OFL)'},
  {id:'dl-cafe24-shiningstar',name:'카페24 빛나는별',cat:'카페24',url:noonnu('cafe24-shiningstar'),kind:'css',family:'DL-Cafe24Shiningstar',src:'카페24 (OFL)'},
  {id:'dl-cafe24-oneprettynight',name:'카페24 고운밤',cat:'카페24',url:noonnu('cafe24-oneprettynight'),kind:'css',family:'DL-Cafe24Oneprettynight',src:'카페24 (OFL)'},
  {id:'dl-cafe24-ssukssuk',name:'카페24 쑥쑥',cat:'카페24',url:noonnu('cafe24-ssukssuk'),kind:'css',family:'DL-Cafe24Ssukssuk',src:'카페24 (OFL)'},
  {id:'dl-cafe24-danjunghae',name:'카페24 단정해',cat:'카페24',url:noonnu('cafe24-danjunghae'),kind:'css',family:'DL-Cafe24Danjunghae',src:'카페24 (OFL)'},
  {id:'dl-cafe24-dangdanghae',name:'카페24 당당해',cat:'카페24',url:noonnu('cafe24-dangdanghae'),kind:'css',family:'DL-Cafe24Dangdanghae',src:'카페24 (OFL)'},
  {id:'dl-cafe24-ohsquare',name:'카페24 아네모네',cat:'카페24',url:noonnu('cafe24-ohsquare'),kind:'css',family:'DL-Cafe24Ohsquare',src:'카페24 (OFL)'},
  {id:'dl-cafe24-ssurround',name:'카페24 써라운드',cat:'카페24',url:noonnu('cafe24-ssurround'),kind:'css',family:'DL-Cafe24Ssurround',src:'카페24 (OFL)'},
  {id:'dl-cafe24-ssurround-air',name:'카페24 써라운드에어',cat:'카페24',url:noonnu('cafe24-ssurround-air'),kind:'css',family:'DL-Cafe24SsurroundAir',src:'카페24 (OFL)'},
  {id:'dl-black-han-sans',name:'검은고딕',cat:'제목·개성',url:gfont('blackhansans/BlackHanSans-Regular.ttf'),kind:'ttf',family:'DL-BlackHanSans',src:'Google Fonts (OFL)'},
  {id:'dl-sunflower',name:'해바라기',cat:'제목·개성',url:gfont('sunflower/Sunflower-Medium.ttf'),kind:'ttf',family:'DL-Sunflower',src:'Google Fonts (OFL)'},
  {id:'dl-gugi',name:'구기',cat:'제목·개성',url:gfont('gugi/Gugi-Regular.ttf'),kind:'ttf',family:'DL-Gugi',src:'Google Fonts (OFL)'},
  {id:'dl-dokdo',name:'독도',cat:'제목·개성',url:gfont('dokdo/Dokdo-Regular.ttf'),kind:'ttf',family:'DL-Dokdo',src:'Google Fonts (OFL)'},
  {id:'dl-east-sea-dokdo',name:'동해독도',cat:'제목·개성',url:gfont('eastseadokdo/EastSeaDokdo-Regular.ttf'),kind:'ttf',family:'DL-EastSeaDokdo',src:'Google Fonts (OFL)'},
  {id:'dl-black-and-white',name:'흑백사진',cat:'제목·개성',url:gfont('blackandwhitepicture/BlackAndWhitePicture-Regular.ttf'),kind:'ttf',family:'DL-BlackAndWhite',src:'Google Fonts (OFL)'},
  {id:'dl-nanum-gothic-coding',name:'나눔고딕코딩',cat:'제목·개성',url:gfont('nanumgothiccoding/NanumGothicCoding-Regular.ttf'),kind:'ttf',family:'DL-NanumGothicCoding',src:'네이버 나눔글꼴 (OFL)'},
  {id:'dl-stylish',name:'스타일리시',cat:'제목·개성',url:gfont('stylish/Stylish-Regular.ttf'),kind:'ttf',family:'DL-Stylish',src:'Google Fonts (OFL)'},
  {id:'dl-noto-sans-kr',name:'Noto Sans KR (용량 큼)',cat:'제목·개성',url:gfont('notosanskr/NotoSansKR%5Bwght%5D.ttf'),kind:'ttf',family:'DL-NotoSansKR',src:'Google Fonts (OFL)'},
  {id:'dl-noto-serif-kr',name:'Noto Serif KR (용량 큼)',cat:'제목·개성',url:gfont('notoserifkr/NotoSerifKR%5Bwght%5D.ttf'),kind:'ttf',family:'DL-NotoSerifKR',src:'Google Fonts (OFL)'}
];

/* ---------- Stickers 30 ---------- */
var STICKERS = [
  {id:'tape-yellow',cat:'테이프',name:'형광테이프 노랑',t:'',bg:'rgba(255,231,120,.75)',w:2.6,h:.62,shape:'tape'},
  {id:'tape-pink',cat:'테이프',name:'형광테이프 분홍',t:'',bg:'rgba(255,183,205,.75)',w:2.6,h:.62,shape:'tape'},
  {id:'tape-mint',cat:'테이프',name:'형광테이프 민트',t:'',bg:'rgba(168,235,205,.75)',w:2.6,h:.62,shape:'tape'},
  {id:'tape-check',cat:'테이프',name:'체크 마스킹테이프',t:'',bg:'repeating-linear-gradient(45deg,rgba(255,170,150,.8) 0 10px,rgba(255,240,230,.8) 10px 20px)',w:2.6,h:.62,shape:'tape'},
  {id:'tape-dot',cat:'테이프',name:'도트 마스킹테이프',t:'',bg:'radial-gradient(circle at 8px 8px,rgba(255,255,255,.95) 4px,transparent 5px) 0 0/22px 22px,rgba(160,190,255,.75)',w:2.6,h:.62,shape:'tape'},
  {id:'bandage',cat:'반창고',name:'반창고',t:'🩹',bg:'',w:1.5,h:1},
  {id:'bandage-heart',cat:'반창고',name:'하트 반창고',t:'💗',bg:'rgba(255,220,228,.9)',w:1.5,h:1,shape:'pill'},
  {id:'bandage-bear',cat:'반창고',name:'곰돌이 반창고',t:'🧸',bg:'rgba(246,215,195,.95)',w:1.5,h:1,shape:'pill'},
  {id:'bandage-star',cat:'반창고',name:'별 반창고',t:'⭐',bg:'rgba(255,243,196,.95)',w:1.5,h:1,shape:'pill'},
  {id:'bandage-flower',cat:'반창고',name:'꽃 반창고',t:'🌸',bg:'rgba(255,230,240,.95)',w:1.5,h:1,shape:'pill'},
  {id:'label-name',cat:'라벨',name:'이름표',t:'이름표',bg:'#fff7dd',color:'#8a6d1f',w:2.2,h:.8,shape:'label'},
  {id:'label-date',cat:'라벨',name:'날짜 라벨',t:'날짜',bg:'#e6f2ff',color:'#3a5a8a',w:2.2,h:.8,shape:'label'},
  {id:'label-important',cat:'라벨',name:'중요 라벨',t:'중요!',bg:'#ffe1dd',color:'#b23a2e',w:2.2,h:.8,shape:'label'},
  {id:'label-check',cat:'라벨',name:'확인 라벨',t:'확인 ✓',bg:'#e2f5e6',color:'#2e7a45',w:2.2,h:.8,shape:'label'},
  {id:'label-memo',cat:'라벨',name:'메모 라벨',t:'메모',bg:'#f1e8ff',color:'#5b4a8e',w:2.2,h:.8,shape:'label'},
  {id:'nat-cherry',cat:'자연',name:'벚꽃',t:'🌸',bg:'',w:1.2,h:1},
  {id:'nat-leaf',cat:'자연',name:'잎사귀',t:'🍃',bg:'',w:1.2,h:1},
  {id:'nat-sunflower',cat:'자연',name:'해바라기',t:'🌻',bg:'',w:1.2,h:1},
  {id:'nat-cloud',cat:'자연',name:'구름',t:'☁️',bg:'',w:1.4,h:1},
  {id:'nat-rainbow',cat:'자연',name:'무지개',t:'🌈',bg:'',w:1.5,h:1},
  {id:'spark-star',cat:'반짝임',name:'별',t:'⭐',bg:'',w:1.2,h:1},
  {id:'spark-sparkle',cat:'반짝임',name:'반짝이',t:'✨',bg:'',w:1.3,h:1},
  {id:'spark-moon',cat:'반짝임',name:'달',t:'🌙',bg:'',w:1.2,h:1},
  {id:'spark-heart',cat:'반짝임',name:'하트',t:'❤️',bg:'',w:1.2,h:1},
  {id:'spark-ribbon',cat:'반짝임',name:'리본',t:'🎀',bg:'',w:1.3,h:1},
  {id:'study-exam',cat:'공부 배지',name:'시험 배지',t:'시험',bg:'#e0483e',color:'#fff',w:1.7,h:.85,shape:'badge'},
  {id:'study-memorize',cat:'공부 배지',name:'암기 배지',t:'암기',bg:'#7c5cff',color:'#fff',w:1.7,h:.85,shape:'badge'},
  {id:'study-homework',cat:'공부 배지',name:'과제 배지',t:'과제',bg:'#ff9f43',color:'#fff',w:1.7,h:.85,shape:'badge'},
  {id:'study-question',cat:'공부 배지',name:'질문 배지',t:'질문?',bg:'#2ea8a0',color:'#fff',w:1.7,h:.85,shape:'badge'},
  {id:'study-review',cat:'공부 배지',name:'복습 배지',t:'복습',bg:'#4a7dd4',color:'#fff',w:1.7,h:.85,shape:'badge'}
];
var PAPERS = [
  {id:'blank',name:'무지'},{id:'line',name:'줄'},{id:'dot',name:'도트'},
  {id:'grid',name:'모눈종이'},{id:'manuscript',name:'원고지'}
];
var EXPORT_FORMATS = [
  {id:'txt',name:'TXT',mime:'text/plain',ext:'txt',desc:'글자만 저장'},
  {id:'pdf',name:'PDF',mime:'application/pdf',ext:'pdf',desc:'보고서 모양 그대로'},
  {id:'docx',name:'DOCX',mime:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',ext:'docx',desc:'워드·한글에서 편집'},
  {id:'hwpx',name:'HWPX',mime:'application/hwp+zip',ext:'hwpx',desc:'한글에서 편집'}
];
function normalizeExportFormats(selected, def) {
  var valid = EXPORT_FORMATS.map(function(f){return f.id;});
  var sel = (selected || []).filter(function(id){return valid.indexOf(id) >= 0;});
  if (!sel.length) sel = [valid.indexOf(def) >= 0 ? def : 'pdf'];
  var d = valid.indexOf(def) >= 0 && sel.indexOf(def) >= 0 ? def : sel[0];
  return {selected: sel, def: d};
}

/* ---------- helpers ---------- */
function fmtTime(ms) {
  if (!ms && ms !== 0) return '00:00';
  var s = Math.max(0, Math.floor(ms / 1000));
  var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  function p(n){return (n < 10 ? '0' : '') + n;}
  return h > 0 ? h + ':' + p(m) + ':' + p(sec) : p(m) + ':' + p(sec);
}
function fmtDate(ts) {
  var d = new Date(ts);
  function p(n){return (n < 10 ? '0' : '') + n;}
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) +
    ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
}
function escXml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}
function escHtml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
function uid() {
  return 'id' + Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
}

/* ---------- local summary draft ---------- */
var STOP = {'그리고':1,'그러나':1,'그래서':1,'이것':1,'저것':1,'그것':1,'여기':1,'저기':1,'거기':1,
  '우리':1,'저희':1,'여러분':1,'여러분들':1,'오늘':1,'지금':1,'이제':1,'다음':1,'이번':1,'저번':1,'정말':1,'매우':1,
  '아주':1,'조금':1,'많이':1,'그냥':1,'일단':1,'먼저':1,'또한':1,'또는':1,'혹은':1,'때문':1,'경우':1,
  '대한':1,'통해':1,'위해':1,'대해':1,'관련':1,'부분':1,'정도':1,'이상':1,'이하':1,'가지':1,'여러':1,
  '모든':1,'어떤':1,'무슨':1,'어느':1,'누구':1,'무엇':1,'어떻게':1,'왜냐하면':1,'예를':1,'들면':1,
  '합니다':1,'입니다':1,'됩니다':1,'있습니다':1,'없습니다':1,'것입니다':1,'수':1,'것':1,'등':1,'및':1,
  /* 부사·호칭·일반 표현 (키워드로 부적합) */
  '이렇게':1,'저렇게':1,'그렇게':1,'이러면':1,'그러면':1,'그러니까':1,'그런데':1,'어쨌든':1,'아무튼':1,
  '진짜':1,'너무':1,'되게':1,'엄청':1,'약간':1,'거의':1,'항상':1,'계속':1,'자꾸':1,'벌써':1,'아직':1,
  '이미':1,'다시':1,'가장':1,'제일':1,'특히':1,'물론':1,'사실':1,'실제로':1,'결국':1,'아마':1,'혹시':1,
  '선생님':1,'교수님':1,'학생':1,'사람':1,'사람들':1,'친구':1,'친구들':1,'형님':1,'누나':1,'언니':1,
  '이미지':1,'영상':1,'화면':1,'댓글':1,'채팅':1,'구독':1,'좋아요':1,'방송':1,'라이브':1,
  '해봤지':1,'해봤지만':1,'해봤다':1,'해봤어요':1,'했지':1,'했어요':1,'했죠':1,'했네요':1,'했거든':1};
/* 동사·형용사 어미로 끝나는 말은 키워드에서 제외 (명사 위주 추출) */
var VERB_END_RE = /(봤지|봤지만|봤다|봤어요|했지|했지만|했다|했어요|했죠|하지|하고|해서|하면|하는|한다|해요|예요|이에요|거예요|거에요|입니다|됩니다|있어요|없어요|같아요|같다|같죠|싶다|싶어요|주세요|보세요|보자|가자|오세요|알죠|모르죠|그렇죠|맞죠|아니죠|잖아요|잖아|거든요|거든|는데요|는데|지만|니까|면서|려고|도록|게요|래요|대요|네요|군요|걸요|어요|아요|여요)$/;
/* 키워드 후보 정리: 조사·복수·관형 어미를 떼어 같은 단어로 합친다 (불장한→불장) */
function keywordStem(w) {
  var prev;
  do {
    prev = w;
    w = w.replace(/(들에서는|들에서|들에게서|들에게|들한테|들보다|들처럼|들까지|들부터|들은|들이|들을|들의|들|에서는|에서|에게서|에게|한테|으로|로서|로써|부터|까지|처럼|보다|마다|조차|밖에|은|는|이|가|을|를|에|로|와|과|도|만|의|께|뿐)$/, '');
  } while (w !== prev && w.length >= 2);
  if (w.length >= 3 && /한$/.test(w)) w = w.slice(0, -1);
  return w;
}
/* 문장 중복 판정용 정규화/유사도 */
function sentenceKey(s) {
  return String(s || '').replace(/[^가-힣a-zA-Z0-9]/g, '');
}
function sentencesSimilar(a, b) {
  var ka = sentenceKey(a), kb = sentenceKey(b);
  if (!ka || !kb) return false;
  if (ka === kb) return true;
  if (ka.length >= 10 && kb.length >= 10 &&
      (ka.indexOf(kb) >= 0 || kb.indexOf(ka) >= 0)) return true;
  var ta = {}, tb = {}, inter = 0, union = 0;
  String(a).split(/\s+/).forEach(function(w){ if (w) ta[w] = 1; });
  String(b).split(/\s+/).forEach(function(w){ if (w) tb[w] = 1; });
  Object.keys(ta).forEach(function(w){ union++; if (tb[w]) inter++; });
  Object.keys(tb).forEach(function(w){ if (!ta[w]) union++; });
  return union > 0 && inter / union >= 0.75;
}
function dedupeSentences(list) {
  var out = [];
  (list || []).forEach(function(s) {
    if (!out.some(function(o){ return sentencesSimilar(o, s); })) out.push(s);
  });
  return out;
}
var EMPHASIS_RE = /시험|중요|꼭|반드시|핵심|기억|주의|포인트|과제|제출|공지|밑줄|외우|암기|출제|평가/;
function summaryDraft(script, opts) {
  opts = opts || {};
  var segs = normalizeSegments(opts.segments);
  var text = String(segs.length ? segmentsToText(segs) : (script || ''))
    .replace(/\s+/g, ' ').trim();
  if (!text) return {keywords: [], sentences: [], examPoints: [], examCandidates: [], text: ''};
  var sentences = dedupeSentences(
    text.split(/(?<=[.!?。])\s+|\n+/).map(function(s){return s.trim();})
      .filter(function(s){return s.length >= 8;}));
  if (!sentences.length) sentences = [text];
  var freq = {};
  text.replace(/[^가-힣a-zA-Z0-9\s]/g, ' ').split(/\s+/).forEach(function(raw) {
    if (!raw || STOP[raw] || VERB_END_RE.test(raw)) return;
    var w = keywordStem(raw);
    if (w.length >= 2 && !STOP[w] && !VERB_END_RE.test(w)) freq[w] = (freq[w] || 0) + 1;
  });
  String(opts.terms || '').split(/[,\n]/).forEach(function(t) {
    t = t.trim();
    if (t.length >= 2 && text.indexOf(t) >= 0) freq[t] = (freq[t] || 0) + 6;
  });
  var ranked = Object.keys(freq).sort(function(a, b){
    return freq[b] - freq[a] || b.length - a.length;
  });
  /* 한 번만 나온 일반 단어는 뒤로: 반복 등장한 단어를 먼저 채운다 */
  var keywords = ranked.filter(function(w){ return freq[w] >= 2; }).slice(0, 8);
  if (keywords.length < 3) {
    ranked.forEach(function(w) {
      if (keywords.length < 8 && keywords.indexOf(w) < 0) keywords.push(w);
    });
  }
  var scored = sentences.map(function(s, i) {
    var score = 0;
    keywords.forEach(function(k){ if (s.indexOf(k) >= 0) score += freq[k]; });
    if (EMPHASIS_RE.test(s) || /정리하면/.test(s)) score += 12;
    if (i === 0) score += 4;
    return {s: s, score: score, i: i};
  });
  var top = dedupeSentences(scored.slice()
    .sort(function(a, b){return b.score - a.score;}).slice(0, 8)
    .sort(function(a, b){return a.i - b.i;}).map(function(x){return x.s;})).slice(0, 5);
  var exam = dedupeSentences(
    sentences.filter(function(s){ return EMPHASIS_RE.test(s); })).slice(0, 5);
  /* 변환 구간이 있으면 시간 표시 + 메모/확정 손글씨 시간대까지 시험 포인트 후보로 */
  var candidates = examCandidates({segments: segs, memos: opts.memos || [],
    pages: opts.pages || []});
  if (candidates.length) {
    var seenCand = [];
    candidates = candidates.filter(function(c) {
      if (seenCand.some(function(t){ return sentencesSimilar(t, c.text); })) return false;
      seenCand.push(c.text); return true;
    });
    exam = candidates.slice(0, 7).map(function(c) {
      return '[' + fmtTime(c.t) + '] ' + c.text +
        (c.reason ? ' (' + c.reason + ')' : '');
    });
  }
  var lines = [];
  lines.push('■ 한눈에 보기');
  lines.push(top[0] || '');
  /* 한눈에 보기와 같은 문장을 핵심 내용 첫 항목으로 반복하지 않는다 */
  var coreItems = top.slice(1);
  if (coreItems.length) {
    lines.push('');
    lines.push('■ 핵심 내용');
    coreItems.forEach(function(s){ lines.push('- ' + s); });
  }
  if (exam.length) {
    lines.push('');
    lines.push('■ 시험 포인트 · 공지');
    exam.forEach(function(s){ lines.push('- ' + s); });
  }
  if (keywords.length) {
    lines.push('');
    lines.push('■ 키워드');
    lines.push(keywords.join(' · '));
  }
  return {keywords: keywords, sentences: top, examPoints: exam,
    examCandidates: candidates, text: lines.join('\n')};
}

/* ---------- 음성 변환 구간(segments) ---------- */
/* 강의 데이터 lec.segments = [{startMs, endMs, text}] (시간순).
   기존 lec.script(직접 입력/평문)는 그대로 두고, 변환 결과가 있으면
   segments가 시간 표시의 기준이 된다. 백업은 state 전체를 담으므로
   segments도 함께 저장·복원된다. */
function normalizeSegments(segs) {
  if (!Array.isArray(segs)) return [];
  var out = [];
  segs.forEach(function(g) {
    if (!g) return;
    var startMs = Math.max(0, Math.round(Number(g.startMs) || 0));
    var endMs = Math.round(Number(g.endMs) || 0);
    if (endMs < startMs) endMs = startMs;
    var text = String(g.text == null ? '' : g.text).trim();
    if (!text) return;
    out.push({startMs: startMs, endMs: endMs, text: text});
  });
  out.sort(function(a, b){ return a.startMs - b.startMs || a.endMs - b.endMs; });
  return out;
}
function segmentsToText(segs) {
  return normalizeSegments(segs).map(function(g){ return g.text; }).join(' ');
}
/* 요약·검색에 쓸 평문: 변환 구간이 있으면 구간 합친 글, 없으면 직접 입력 */
function scriptTextOf(lec) {
  if (!lec) return '';
  var segs = normalizeSegments(lec.segments);
  if (segs.length) return segmentsToText(segs);
  return String(lec.script || '');
}
/* 이어서 변환 시작 위치 = 마지막 완료 구간의 끝 */
function lastSegmentEndMs(segs) {
  var list = normalizeSegments(segs);
  if (!list.length) return 0;
  return list.reduce(function(m, g){ return Math.max(m, g.endMs); }, 0);
}
/* 구간 하나를 넣는다. 같은 시작 시간 구간이 다시 오면(이어하기 겹침 등)
   새 내용으로 교체해 중복을 막는다. 원본 배열은 건드리지 않는다. */
function upsertSegment(segs, seg) {
  var list = normalizeSegments(segs);
  var one = normalizeSegments([seg]);
  if (!one.length) return list;
  var g = one[0];
  var idx = -1;
  for (var i = 0; i < list.length; i++) {
    if (list[i].startMs === g.startMs) { idx = i; break; }
  }
  if (idx >= 0) list[idx] = g; else list.push(g);
  return normalizeSegments(list);
}
/* 과목 전문용어 입력란 글 -> 변환 엔진에 미리 알려 줄 prompt.
   쉼표/줄바꿈으로 나눈 용어를 한 문장으로 묶는다. */
function buildAsrPrompt(folderName, terms) {
  var list = String(terms || '').split(/[,\n]/)
    .map(function(t){ return t.trim(); })
    .filter(function(t){ return t.length >= 2; });
  var parts = [];
  if (folderName) parts.push(String(folderName) + ' 강의입니다.');
  if (list.length) parts.push('다음 전문용어가 나옵니다: ' + list.join(', ') + '.');
  return parts.join(' ');
}
/* 시험 포인트 후보: 강조 표현 구간 + 메모/확정 손글씨가 붙은 시간대 구간.
   반환 [{t, endMs, text, reason}] 시간순, 같은 구간은 한 번만. */
function examCandidates(lec) {
  lec = lec || {};
  var segs = normalizeSegments(lec.segments);
  if (!segs.length) return [];
  var byStart = {};
  function add(g, reason) {
    var cur = byStart[g.startMs];
    if (cur) {
      if (reason && cur.reason.indexOf(reason) < 0) {
        cur.reason = cur.reason ? cur.reason + ' · ' + reason : reason;
      }
      return;
    }
    byStart[g.startMs] = {t: g.startMs, endMs: g.endMs, text: g.text, reason: reason || ''};
  }
  segs.forEach(function(g) { if (EMPHASIS_RE.test(g.text)) add(g, '강조 표현'); });
  var marks = [];
  (lec.memos || []).forEach(function(m) {
    if (m && m.t != null) marks.push({t: Number(m.t) || 0, reason: '메모 표시 구간'});
  });
  exportPages(lec).forEach(function(ep) {
    if (ep.page.recT != null) {
      marks.push({t: Number(ep.page.recT) || 0, reason: '손글씨 표시 구간'});
    }
  });
  marks.forEach(function(mark) {
    var hit = null;
    for (var i = 0; i < segs.length; i++) {
      if (mark.t >= segs[i].startMs && mark.t < Math.max(segs[i].endMs, segs[i].startMs + 1)) {
        hit = segs[i]; break;
      }
    }
    if (!hit) { /* 구간 사이 빈틈이면 가장 가까운 구간(60초 안) */
      var best = null, bestDist = 60000;
      segs.forEach(function(g) {
        var d = mark.t < g.startMs ? g.startMs - mark.t : mark.t - g.endMs;
        if (d < bestDist) { bestDist = d; best = g; }
      });
      hit = best;
    }
    if (hit) add(hit, mark.reason);
  });
  return Object.keys(byStart).map(function(k){ return byStart[k]; })
    .sort(function(a, b){ return a.t - b.t; });
}
/* 시간순 타임라인: 변환 구간 사이에 메모·확정 손글씨를 시간 위치에 끼운다.
   임시 손글씨는 제외. 반환 [{t, kind:'segment'|'memo'|'hand', text, idx?}] */
function lectureTimeline(lec) {
  lec = lec || {};
  var items = normalizeSegments(lec.segments).map(function(g) {
    return {t: g.startMs, kind: 'segment', text: g.text};
  });
  (lec.memos || []).forEach(function(m) {
    items.push({t: Number(m.t) || 0, kind: 'memo', text: String(m.text || '')});
  });
  exportPages(lec).forEach(function(ep) {
    items.push({t: ep.page.recT != null ? Number(ep.page.recT) : null,
      kind: 'hand', idx: ep.idx,
      text: '손글씨 ' + (ep.idx + 1) + '쪽'});
  });
  var order = {memo: 0, hand: 1, segment: 2};
  return items.sort(function(a, b) {
    if (a.t == null && b.t == null) return order[a.kind] - order[b.kind];
    if (a.t == null) return 1;
    if (b.t == null) return -1;
    return a.t - b.t || order[a.kind] - order[b.kind];
  });
}

/* ---------- zip (stored) ---------- */
var CRC_TABLE = null;
function crc32(bytes) {
  if (!CRC_TABLE) {
    CRC_TABLE = new Int32Array(256);
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      CRC_TABLE[n] = c;
    }
  }
  var crc = -1;
  for (var i = 0; i < bytes.length; i++) {
    crc = (crc >>> 8) ^ CRC_TABLE[(crc ^ bytes[i]) & 0xFF];
  }
  return (crc ^ -1) >>> 0;
}
function utf8(str) {
  if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(str);
  var out = [], i, c;
  var s = unescape(encodeURIComponent(str));
  for (i = 0; i < s.length; i++) { c = s.charCodeAt(i); out.push(c & 0xFF); }
  return new Uint8Array(out);
}
function zipStore(files) {
  var chunks = [], central = [], offset = 0;
  function u16(v){ return [v & 0xFF, (v >> 8) & 0xFF]; }
  function u32(v){ return [v & 0xFF, (v >> 8) & 0xFF, (v >> 16) & 0xFF, (v >>> 24) & 0xFF]; }
  files.forEach(function(f) {
    var name = utf8(f.name), data = f.data, crc = crc32(data);
    var local = [].concat(u32(0x04034b50), u16(20), u16(0x0800), u16(0), u16(0), u16(0x21),
      u32(crc), u32(data.length), u32(data.length), u16(name.length), u16(0));
    chunks.push(new Uint8Array(local), name, data);
    var cen = [].concat(u32(0x02014b50), u16(20), u16(20), u16(0x0800), u16(0), u16(0), u16(0x21),
      u32(crc), u32(data.length), u32(data.length), u16(name.length),
      u16(0), u16(0), u16(0), u16(0), u32(0), u32(offset));
    central.push(new Uint8Array(cen), name);
    offset += local.length + name.length + data.length;
  });
  var centralSize = central.reduce(function(a, c){return a + c.length;}, 0);
  var end = new Uint8Array([].concat(u32(0x06054b50), u16(0), u16(0),
    u16(files.length), u16(files.length), u32(centralSize), u32(offset), u16(0)));
  var total = offset + centralSize + end.length;
  var out = new Uint8Array(total), pos = 0;
  chunks.concat(central, [end]).forEach(function(c){ out.set(c, pos); pos += c.length; });
  return out;
}
function bytesToBase64(bytes) {
  var bin = '', CH = 0x8000;
  for (var i = 0; i < bytes.length; i += CH) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
  }
  return btoa(bin);
}
function base64ToBytes(b64) {
  var bin = atob(b64), out = new Uint8Array(bin.length);
  for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/* ---------- handwriting page state ---------- */
/* 손글씨 페이지는 쓰는 동안 임시보관되고, 저장 버튼을 눌러야 확정된다.
   확정된 페이지만 보고서 내보내기에 들어간다. confirmed 값이 없는 예전
   버전 페이지는 이미 저장돼 있던 것으로 보고 확정으로 간주한다.
   빈 페이지(획·스티커 없음)는 확정/내보내기 대상에서 제외한다. */
function pageHasContent(page) {
  return !!page && (((page.strokes || []).length > 0) ||
    ((page.stickers || []).length > 0));
}
function pageConfirmed(page) {
  return pageHasContent(page) && page.confirmed !== false;
}
function pageIsTemp(page) {
  return pageHasContent(page) && page.confirmed === false;
}
/* 보고서에 들어갈 확정 페이지 목록. idx는 앱에서의 원래 쪽 번호(0부터). */
function exportPages(lec) {
  var out = [];
  (lec.pages || []).forEach(function(p, i) {
    if (pageConfirmed(p)) out.push({page: p, idx: i});
  });
  return out;
}

/* ---------- 보고서 구조 ---------- */
/* 요약 글(■ 한눈에 보기/핵심 내용/시험 포인트/키워드)을 보고서 항목으로 나눈다.
   형식이 다르면 전체를 한눈에 보기로 둔다. */
function parseSummary(summary) {
  var out = {overview: '', core: [], exam: [], keywords: []};
  var text = String(summary || '').trim();
  if (!text) return out;
  var section = 'overview';
  var sawHeading = false;
  text.split('\n').forEach(function(raw) {
    var line = raw.trim();
    var m = line.match(/^■\s*(.+)$/);
    if (m) {
      sawHeading = true;
      var name = m[1];
      if (/한눈에/.test(name)) section = 'overview';
      else if (/핵심/.test(name)) section = 'core';
      else if (/시험|공지/.test(name)) section = 'exam';
      else if (/키워드/.test(name)) section = 'keywords';
      else section = 'core';
      return;
    }
    if (!line) return;
    if (section === 'overview') {
      out.overview = out.overview ? out.overview + '\n' + line : line;
    } else if (section === 'keywords') {
      line.split(/[·,]/).forEach(function(k) {
        k = k.trim().replace(/^-\s*/, '');
        if (k) out.keywords.push(k);
      });
    } else {
      out[section].push(line.replace(/^-\s*/, ''));
    }
  });
  if (!sawHeading) { out.overview = text; out.core = []; out.exam = []; out.keywords = []; }
  return out;
}
/* 보고서 만들기에 보여 줄 개수 요약 */
function reportStats(lec) {
  lec = lec || {};
  var pages = lec.pages || [];
  return {
    segments: normalizeSegments(lec.segments).length,
    memos: (lec.memos || []).length,
    confirmedPages: pages.filter(function(p){ return pageConfirmed(p); }).length,
    tempPages: pages.filter(function(p){ return pageIsTemp(p); }).length,
    hasSummary: !!String(lec.summary || '').trim(),
    hasScript: !!scriptTextOf(lec).trim(),
    converted: normalizeSegments(lec.segments).length > 0 &&
      (!lec.asr || lec.asr.status === 'done')
  };
}
/* 메모와 확정 손글씨만 시간순으로 (임시 손글씨 제외) */
function memoHandTimeline(lec) {
  return lectureTimeline(lec).filter(function(item){ return item.kind !== 'segment'; });
}

/* ---------- export builders ---------- */
/* 보고서 순서: 제목·폴더·날짜 → 한눈에 보기 → 시험 포인트 → 키워드 →
   메모·확정 손글씨 시간순 → 손글씨 그림 → 시간 표시 스크립트 전체.
   opts.includeMemo/includeHand가 false면 해당 항목을 뺀다. */
function lectureSections(lec, folderName, opts) {
  opts = opts || {};
  var includeMemo = opts.includeMemo !== false;
  var includeHand = opts.includeHand !== false;
  var secs = [];
  secs.push({h: lec.title || '제목 없는 강의', level: 0});
  secs.push({p: (folderName ? folderName + ' · ' : '') + fmtDate(lec.date) +
    (lec.durationMs ? ' · ' + fmtTime(lec.durationMs) : '')});
  var parsed = parseSummary(lec.summary);
  secs.push({h: '한눈에 보기', level: 1});
  secs.push({p: parsed.overview || '(요약 없음)'});
  if (parsed.core.length) {
    secs.push({h: '핵심 내용', level: 1});
    parsed.core.forEach(function(s){ secs.push({p: '- ' + s}); });
  }
  secs.push({h: '시험 포인트', level: 1});
  if (parsed.exam.length) parsed.exam.forEach(function(s){
    secs.push({p: '- ' + s});
  }); else secs.push({p: '(시험 포인트 없음)'});
  var keywords = (lec.keywords && lec.keywords.length) ? lec.keywords : parsed.keywords;
  secs.push({h: '키워드', level: 1});
  secs.push({p: keywords.length ? keywords.join(' · ') : '(키워드 없음)'});
  secs.push({h: '메모·확정 손글씨 시간순', level: 1});
  var timeline = memoHandTimeline(lec).filter(function(item) {
    return (item.kind === 'memo' && includeMemo) ||
      (item.kind === 'hand' && includeHand);
  });
  if (timeline.length) timeline.forEach(function(item) {
    var when = item.t != null ? '[' + fmtTime(item.t) + '] ' : '[녹음 외] ';
    if (item.kind === 'memo') secs.push({p: when + '📝 메모: ' + item.text});
    else secs.push({p: when + '✏️ ' + item.text + ' (아래 손글씨 노트 그림 참고)'});
  }); else secs.push({p: '(메모·확정 손글씨 없음)'});
  if (includeHand) {
    secs.push({h: '손글씨 노트', level: 1, images: true,
      captions: exportPages(lec).map(function(ep){
        return '손글씨 ' + (ep.idx + 1) + '쪽 · ' +
          (ep.page.recT != null ? fmtTime(ep.page.recT) : '녹음 외 필기');
      })});
  }
  var segs = normalizeSegments(lec.segments);
  secs.push({h: '스크립트 전체', level: 1});
  if (segs.length) {
    segs.forEach(function(g) {
      secs.push({p: '[' + fmtTime(g.startMs) + '] ' + g.text});
    });
  } else {
    secs.push({p: lec.script || '(스크립트 없음)'});
  }
  if (lec.manualScript && String(lec.manualScript).trim()) {
    secs.push({h: '직접 입력해 둔 스크립트', level: 1});
    secs.push({p: String(lec.manualScript)});
  }
  return secs;
}
function buildTxt(lec, folderName, opts) {
  var lines = [];
  lectureSections(lec, folderName, opts).forEach(function(s) {
    if (s.h) { lines.push('', (s.level === 0 ? '' : '■ ') + s.h, ''); }
    else if (s.p) lines.push(s.p);
    if (s.images) {
      if ((s.captions || []).length) {
        s.captions.forEach(function(cap){ lines.push(cap); });
        lines.push('(손글씨 페이지는 PDF/DOCX/HWPX 파일에서 그림으로 볼 수 있습니다)');
      } else {
        lines.push('(보고서에 반영할 확정 손글씨 페이지 없음)');
      }
    }
  });
  lines.push('', '— 강의새김에서 내보냄');
  return lines.join('\n').replace(/^\n+/, '');
}
function buildDocx(lec, folderName, images, opts) {
  images = images || [];
  var body = '', imgIdx = 0;
  lectureSections(lec, folderName, opts).forEach(function(s) {
    if (s.h) {
      var sz = s.level === 0 ? 40 : 30;
      body += '<w:p><w:pPr><w:spacing w:before="240" w:after="120"/></w:pPr><w:r><w:rPr>' +
        '<w:b/><w:sz w:val="' + sz + '"/><w:szCs w:val="' + sz + '"/></w:rPr>' +
        '<w:t xml:space="preserve">' + escXml(s.h) + '</w:t></w:r></w:p>';
    } else if (s.p) {
      String(s.p).split('\n').forEach(function(line) {
        body += '<w:p><w:pPr><w:spacing w:after="80" w:line="360" w:lineRule="auto"/></w:pPr>' +
          '<w:r><w:rPr><w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr>' +
          '<w:t xml:space="preserve">' + escXml(line) + '</w:t></w:r></w:p>';
      });
    }
    if (s.images) {
      if (!images.length) {
        body += '<w:p><w:r><w:t>(보고서에 반영할 확정 손글씨 페이지 없음)</w:t></w:r></w:p>';
      }
      images.forEach(function(img) {
        var cap = (s.captions || [])[imgIdx];
        if (cap) {
          body += '<w:p><w:pPr><w:spacing w:before="200" w:after="80"/></w:pPr><w:r><w:rPr>' +
            '<w:b/><w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr>' +
            '<w:t xml:space="preserve">' + escXml(cap) + '</w:t></w:r></w:p>';
        }
        imgIdx++;
        var cx = 5029200, cy = Math.round(cx * (img.h / img.w));
        body += '<w:p><w:r><w:drawing><wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing">' +
          '<wp:extent cx="' + cx + '" cy="' + cy + '"/><wp:docPr id="' + imgIdx + '" name="handwriting' + imgIdx + '"/>' +
          '<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">' +
          '<a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
          '<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
          '<pic:nvPicPr><pic:cNvPr id="' + imgIdx + '" name="image' + imgIdx + '.png"/><pic:cNvPicPr/></pic:nvPicPr>' +
          '<pic:blipFill><a:blip r:embed="rIdImg' + imgIdx + '" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"/>' +
          '<a:stretch><a:fillRect/></a:stretch></pic:blipFill>' +
          '<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="' + cx + '" cy="' + cy + '"/></a:xfrm>' +
          '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic>' +
          '</a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>';
      });
    }
  });
  var documentXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
    '<w:body>' + body +
    '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134"/></w:sectPr>' +
    '</w:body></w:document>';
  var rels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
    '</Relationships>';
  var docRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    images.map(function(_, i) {
      return '<Relationship Id="rIdImg' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image' + (i + 1) + '.png"/>';
    }).join('') + '</Relationships>';
  var contentTypes = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Default Extension="png" ContentType="image/png"/>' +
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
    '</Types>';
  var files = [
    {name: '[Content_Types].xml', data: utf8(contentTypes)},
    {name: '_rels/.rels', data: utf8(rels)},
    {name: 'word/document.xml', data: utf8(documentXml)},
    {name: 'word/_rels/document.xml.rels', data: utf8(docRels)}
  ];
  images.forEach(function(img, i) {
    files.push({name: 'word/media/image' + (i + 1) + '.png', data: img.data});
  });
  return zipStore(files);
}
function buildHwpx(lec, folderName, images, opts) {
  images = images || [];
  var paras = '', imgIdx = 0;
  function para(text, style) {
    return '<hp:p id="0" paraPrIDRef="' + (style || 0) + '" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0">' +
      '<hp:run charPrIDRef="' + (style || 0) + '"><hp:t>' + escXml(text) + '</hp:t></hp:run>' +
      '<hp:linesegarray><hp:lineseg textpos="0" vertpos="0" vertsize="1000" textheight="1000" baseline="850" spacing="600" horzpos="0" horzsize="42520" flags="393216"/></hp:linesegarray></hp:p>';
  }
  lectureSections(lec, folderName, opts).forEach(function(s) {
    if (s.h) paras += para(s.h, s.level === 0 ? 1 : 2);
    else if (s.p) String(s.p).split('\n').forEach(function(line){ paras += para(line, 0); });
    if (s.images) {
      if (!images.length) paras += para('(보고서에 반영할 확정 손글씨 페이지 없음)', 0);
      images.forEach(function(img) {
        var cap = (s.captions || [])[imgIdx];
        if (cap) paras += para(cap, 2);
        imgIdx++;
        var w = 42520, h = Math.round(w * (img.h / img.w));
        paras += '<hp:p id="0" paraPrIDRef="0" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0">' +
          '<hp:run charPrIDRef="0"><hp:pic id="' + (1000 + imgIdx) + '" zOrder="0" numberingType="PICTURE" ' +
          'textWrap="TOP_AND_BOTTOM" textFlow="BOTH_SIDES" lock="0" dropcapstyle="None" href="" groupLevel="0" instid="' + (2000 + imgIdx) + '" reverse="0">' +
          '<hp:offset x="0" y="0"/><hp:orgSz width="' + w + '" height="' + h + '"/>' +
          '<hp:curSz width="' + w + '" height="' + h + '"/><hp:flip horizontal="0" vertical="0"/>' +
          '<hp:rotationInfo angle="0" centerX="' + Math.round(w/2) + '" centerY="' + Math.round(h/2) + '" rotateimage="1"/>' +
          '<hp:renderingInfo><hc:transMatrix e1="1" e2="0" e3="0" e4="0" e5="1" e6="0"/>' +
          '<hc:scaMatrix e1="1" e2="0" e3="0" e4="0" e5="1" e6="0"/>' +
          '<hc:rotMatrix e1="1" e2="0" e3="0" e4="0" e5="1" e6="0"/></hp:renderingInfo>' +
          '<hc:img binaryItemIDRef="image' + imgIdx + '" bright="0" contrast="0" effect="REAL_PIC" alpha="0"/>' +
          '<hp:imgRect><hc:pt0 x="0" y="0"/><hc:pt1 x="' + w + '" y="0"/><hc:pt2 x="' + w + '" y="' + h + '"/><hc:pt3 x="0" y="' + h + '"/></hp:imgRect>' +
          '<hp:imgClip left="0" right="' + w + '" top="0" bottom="' + h + '"/>' +
          '<hp:inMargin left="0" right="0" top="0" bottom="0"/><hp:imgDim dimwidth="' + w + '" dimheight="' + h + '"/>' +
          '<hp:effects/><hp:sz width="' + w + '" widthRelTo="ABSOLUTE" height="' + h + '" heightRelTo="ABSOLUTE" protect="0"/>' +
          '<hp:pos treatAsChar="1" affectLSpacing="0" flowWithText="1" allowOverlap="0" holdAnchorAndSO="0" vertRelTo="PARA" horzRelTo="COLUMN" vertAlign="TOP" horzAlign="LEFT" vertOffset="0" horzOffset="0"/>' +
          '<hp:outMargin left="0" right="0" top="0" bottom="0"/>' +
          '</hp:pic></hp:run>' +
          '<hp:linesegarray><hp:lineseg textpos="0" vertpos="0" vertsize="' + h + '" textheight="' + h + '" baseline="' + Math.round(h*0.85) + '" spacing="600" horzpos="0" horzsize="42520" flags="393216"/></hp:linesegarray></hp:p>';
      });
    }
  });
  var section = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<hs:sec xmlns:hs="http://www.hancom.co.kr/hwpml/2011/section" ' +
    'xmlns:hp="http://www.hancom.co.kr/hwpml/2011/paragraph" ' +
    'xmlns:hc="http://www.hancom.co.kr/hwpml/2011/core">' +
    '<hp:p id="0" paraPrIDRef="0" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0">' +
    '<hp:run charPrIDRef="0"><hp:secPr id="" textDirection="HORIZONTAL" spaceColumns="1134" tabStop="8000" tabStopVal="4000" tabStopUnit="HWPUNIT" outlineShapeIDRef="1" memoShapeIDRef="0" textVerticalWidthHead="0" masterPageCnt="0">' +
    '<hp:grid lineGrid="0" charGrid="0" wonggojiFormat="0"/><hp:startNum pageStartsOn="BOTH" page="0" pic="0" tbl="0" equation="0"/>' +
    '<hp:visibility hideFirstHeader="0" hideFirstFooter="0" hideFirstMasterPage="0" border="SHOW_ALL" fill="SHOW_ALL" hideFirstPageNum="0" hideFirstEmptyLine="0" showLineNumber="0"/>' +
    '<hp:lineNumberShape restartType="0" countBy="0" distance="0" startNumber="0"/>' +
    '<hp:pagePr landscape="WIDELY" width="59528" height="84188" gutterType="LEFT_ONLY">' +
    '<hp:margin header="4252" footer="4252" gutter="0" left="8504" right="8504" top="5668" bottom="4252"/></hp:pagePr>' +
    '<hp:footNotePr><hp:autoNumFormat type="DIGIT" userChar="" prefixChar="" suffixChar=")" supscript="0"/>' +
    '<hp:noteLine length="-1" type="SOLID" width="0.12 mm" color="#000000"/><hp:noteSpacing betweenNotes="283" belowLine="567" aboveLine="850"/>' +
    '<hp:numbering type="CONTINUOUS" newNum="1"/><hp:placement place="EACH_COLUMN" beneathText="0"/></hp:footNotePr>' +
    '<hp:endNotePr><hp:autoNumFormat type="DIGIT" userChar="" prefixChar="" suffixChar=")" supscript="0"/>' +
    '<hp:noteLine length="14692344" type="SOLID" width="0.12 mm" color="#000000"/><hp:noteSpacing betweenNotes="0" belowLine="567" aboveLine="850"/>' +
    '<hp:numbering type="CONTINUOUS" newNum="1"/><hp:placement place="END_OF_DOCUMENT" beneathText="0"/></hp:endNotePr>' +
    '<hp:pageBorderFill type="BOTH" borderFillIDRef="1" textBorder="PAPER" headerInside="0" footerInside="0" fillArea="PAPER">' +
    '<hp:offset left="1417" right="1417" top="1417" bottom="1417"/></hp:pageBorderFill>' +
    '<hp:pageBorderFill type="EVEN" borderFillIDRef="1" textBorder="PAPER" headerInside="0" footerInside="0" fillArea="PAPER">' +
    '<hp:offset left="1417" right="1417" top="1417" bottom="1417"/></hp:pageBorderFill>' +
    '<hp:pageBorderFill type="ODD" borderFillIDRef="1" textBorder="PAPER" headerInside="0" footerInside="0" fillArea="PAPER">' +
    '<hp:offset left="1417" right="1417" top="1417" bottom="1417"/></hp:pageBorderFill>' +
    '</hp:secPr><hp:ctrl><hp:colPr id="" type="NEWSPAPER" layout="LEFT" colCount="1" sameSz="1" sameGap="0"/></hp:ctrl></hp:run>' +
    '<hp:linesegarray><hp:lineseg textpos="0" vertpos="0" vertsize="1000" textheight="1000" baseline="850" spacing="600" horzpos="0" horzsize="42520" flags="393216"/></hp:linesegarray></hp:p>' +
    paras + '</hs:sec>';
  var header = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<hh:head xmlns:hh="http://www.hancom.co.kr/hwpml/2011/head" ' +
    'xmlns:hp="http://www.hancom.co.kr/hwpml/2011/paragraph" ' +
    'xmlns:hc="http://www.hancom.co.kr/hwpml/2011/core" version="1.4" secCnt="1">' +
    '<hh:beginNum page="1" footnote="1" endnote="1" pic="1" tbl="1" equation="1"/>' +
    '<hh:refList>' +
    '<hh:fontfaces itemCnt="1"><hh:fontface lang="HANGUL" fontCnt="1">' +
    '<hh:font id="0" face="함초롬바탕" type="TTF" isEmbedded="0" binaryItemIDRef=""/></hh:fontface></hh:fontfaces>' +
    '<hh:borderFills itemCnt="1"><hh:borderFill id="1" threeD="0" shadow="0" centerLine="NONE" breakCellSeparateLine="0">' +
    '<hh:slash type="NONE" Crooked="0" isCounter="0"/><hh:backSlash type="NONE" Crooked="0" isCounter="0"/>' +
    '<hh:leftBorder type="NONE" width="0.1 mm" color="#000000"/><hh:rightBorder type="NONE" width="0.1 mm" color="#000000"/>' +
    '<hh:topBorder type="NONE" width="0.1 mm" color="#000000"/><hh:bottomBorder type="NONE" width="0.1 mm" color="#000000"/>' +
    '<hh:diagonal type="NONE" width="0.1 mm" color="#000000"/></hh:borderFill></hh:borderFills>' +
    '<hh:charProperties itemCnt="3">' +
    '<hh:charPr id="0" height="1000" textColor="#000000" shadeColor="none" useFontSpace="0" useKerning="0" symMark="NONE" borderFillIDRef="1">' +
    '<hh:fontRef hangul="0" latin="0" hanja="0" japanese="0" other="0" symbol="0" user="0"/>' +
    '<hh:ratio hangul="100" latin="100" hanja="100" japanese="100" other="100" symbol="100" user="100"/>' +
    '<hh:spacing hangul="0" latin="0" hanja="0" japanese="0" other="0" symbol="0" user="0"/>' +
    '<hh:relSz hangul="100" latin="100" hanja="100" japanese="100" other="100" symbol="100" user="100"/>' +
    '<hh:offset hangul="0" latin="0" hanja="0" japanese="0" other="0" symbol="0" user="0"/></hh:charPr>' +
    '<hh:charPr id="1" height="2000" textColor="#000000" shadeColor="none" useFontSpace="0" useKerning="0" symMark="NONE" borderFillIDRef="1">' +
    '<hh:fontRef hangul="0" latin="0" hanja="0" japanese="0" other="0" symbol="0" user="0"/>' +
    '<hh:ratio hangul="100" latin="100" hanja="100" japanese="100" other="100" symbol="100" user="100"/>' +
    '<hh:spacing hangul="0" latin="0" hanja="0" japanese="0" other="0" symbol="0" user="0"/>' +
    '<hh:relSz hangul="100" latin="100" hanja="100" japanese="100" other="100" symbol="100" user="100"/>' +
    '<hh:offset hangul="0" latin="0" hanja="0" japanese="0" other="0" symbol="0" user="0"/><hh:bold/></hh:charPr>' +
    '<hh:charPr id="2" height="1400" textColor="#000000" shadeColor="none" useFontSpace="0" useKerning="0" symMark="NONE" borderFillIDRef="1">' +
    '<hh:fontRef hangul="0" latin="0" hanja="0" japanese="0" other="0" symbol="0" user="0"/>' +
    '<hh:ratio hangul="100" latin="100" hanja="100" japanese="100" other="100" symbol="100" user="100"/>' +
    '<hh:spacing hangul="0" latin="0" hanja="0" japanese="0" other="0" symbol="0" user="0"/>' +
    '<hh:relSz hangul="100" latin="100" hanja="100" japanese="100" other="100" symbol="100" user="100"/>' +
    '<hh:offset hangul="0" latin="0" hanja="0" japanese="0" other="0" symbol="0" user="0"/><hh:bold/></hh:charPr>' +
    '</hh:charProperties>' +
    '<hh:paraProperties itemCnt="3">' +
    [0,1,2].map(function(i){
      return '<hh:paraPr id="' + i + '" tabPrIDRef="0" condense="0" fontLineHeight="0" snapToGrid="1" suppressLineNumbers="0" checked="0">' +
      '<hh:align horizontal="JUSTIFY" vertical="BASELINE"/><hh:heading type="NONE" idRef="0" level="0"/>' +
      '<hh:breakSetting breakLatinWord="KEEP_WORD" breakNonLatinWord="KEEP_WORD" widowOrphan="0" keepWithNext="0" keepLines="0" pageBreakBefore="0" lineWrap="BREAK"/>' +
      '<hh:autoSpacing eAsianEng="0" eAsianNum="0"/>' +
      '<hh:margin><hc:intent value="0" unit="HWPUNIT"/><hc:left value="0" unit="HWPUNIT"/><hc:right value="0" unit="HWPUNIT"/>' +
      '<hc:prev value="' + (i ? 600 : 0) + '" unit="HWPUNIT"/><hc:next value="300" unit="HWPUNIT"/></hh:margin>' +
      '<hh:lineSpacing type="PERCENT" value="160" unit="HWPUNIT"/>' +
      '<hh:border borderFillIDRef="1" offsetLeft="0" offsetRight="0" offsetTop="0" offsetBottom="0" connect="0" ignoreMargin="0"/></hh:paraPr>';
    }).join('') +
    '</hh:paraProperties>' +
    '<hh:styles itemCnt="1"><hh:style id="0" type="PARA" name="바탕글" engName="Normal" paraPrIDRef="0" charPrIDRef="0" nextStyleIDRef="0" langID="1042" lockForm="0"/></hh:styles>' +
    '</hh:refList></hh:head>';
  var container = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<ocf:container xmlns:ocf="urn:oasis:names:tc:opendocument:xmlns:container" ' +
    'xmlns:hpf="http://www.hancom.co.kr/schema/2011/hpf">' +
    '<ocf:rootfiles><ocf:rootfile full-path="Contents/content.hpf" media-type="application/hwpml-package+xml"/>' +
    '</ocf:rootfiles></ocf:container>';
  var manifestItems = '<opf:item id="header" href="Contents/header.xml" media-type="application/xml"/>' +
    '<opf:item id="section0" href="Contents/section0.xml" media-type="application/xml"/>' +
    images.map(function(_, i) {
      return '<opf:item id="image' + (i + 1) + '" href="BinData/image' + (i + 1) + '.png" media-type="image/png" isEmbeded="1"/>';
    }).join('');
  var contentHpf = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<opf:package xmlns:opf="http://www.idpf.org/2007/opf/" version="" unique-identifier="" id="">' +
    '<opf:metadata><opf:title>' + escXml(lec.title || '강의새김') + '</opf:title>' +
    '<opf:language>ko</opf:language>' +
    '<opf:meta name="creator" content="text">강의새김</opf:meta></opf:metadata>' +
    '<opf:manifest>' + manifestItems + '</opf:manifest>' +
    '<opf:spine><opf:itemref idref="header" linear="yes"/><opf:itemref idref="section0" linear="yes"/></opf:spine>' +
    '</opf:package>';
  var files = [
    {name: 'mimetype', data: utf8('application/hwp+zip')},
    {name: 'META-INF/container.xml', data: utf8(container)},
    {name: 'Contents/content.hpf', data: utf8(contentHpf)},
    {name: 'Contents/header.xml', data: utf8(header)},
    {name: 'Contents/section0.xml', data: utf8(section)}
  ];
  images.forEach(function(img, i) {
    files.push({name: 'BinData/image' + (i + 1) + '.png', data: img.data});
  });
  return zipStore(files);
}
function buildPdfFromJpegs(pages) {
  // pages: [{data:Uint8Array(jpeg), w, h}] rendered A4 full-bleed
  var objects = [];
  function obj(body) { objects.push(body); return objects.length; }
  var pageIds = [], contentIds = [], imageIds = [];
  // reserve: 1 catalog, 2 pages; then per page: page, content, image
  var nextId = 3;
  pages.forEach(function() {
    pageIds.push(nextId++); contentIds.push(nextId++); imageIds.push(nextId++);
  });
  var bodies = {};
  bodies[1] = utf8('<< /Type /Catalog /Pages 2 0 R >>');
  bodies[2] = utf8('<< /Type /Pages /Count ' + pages.length + ' /Kids [' +
    pageIds.map(function(id){return id + ' 0 R';}).join(' ') + '] >>');
  pages.forEach(function(pg, i) {
    bodies[pageIds[i]] = utf8('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] ' +
      '/Resources << /XObject << /Im0 ' + imageIds[i] + ' 0 R >> >> ' +
      '/Contents ' + contentIds[i] + ' 0 R >>');
    var content = 'q 595 0 0 842 0 0 cm /Im0 Do Q';
    bodies[contentIds[i]] = utf8('<< /Length ' + content.length + ' >>\nstream\n' + content + '\nendstream');
    var head = utf8('<< /Type /XObject /Subtype /Image /Width ' + pg.w + ' /Height ' + pg.h +
      ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + pg.data.length + ' >>\nstream\n');
    var tail = utf8('\nendstream');
    var full = new Uint8Array(head.length + pg.data.length + tail.length);
    full.set(head, 0); full.set(pg.data, head.length); full.set(tail, head.length + pg.data.length);
    bodies[imageIds[i]] = full;
  });
  var chunks = [utf8('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n')], offsets = {}, pos = chunks[0].length;
  for (var id = 1; id < nextId; id++) {
    offsets[id] = pos;
    var head = utf8(id + ' 0 obj\n'), tail = utf8('\nendobj\n');
    chunks.push(head, bodies[id], tail);
    pos += head.length + bodies[id].length + tail.length;
  }
  var xrefPos = pos;
  var xref = 'xref\n0 ' + nextId + '\n0000000000 65535 f \n';
  for (var j = 1; j < nextId; j++) {
    xref += String(offsets[j]).padStart(10, '0') + ' 00000 n \n';
  }
  xref += 'trailer\n<< /Size ' + nextId + ' /Root 1 0 R >>\nstartxref\n' + xrefPos + '\n%%EOF';
  chunks.push(utf8(xref));
  var total = chunks.reduce(function(a, c){return a + c.length;}, 0);
  var out = new Uint8Array(total), p = 0;
  chunks.forEach(function(c){ out.set(c, p); p += c.length; });
  return out;
}


/* ---- 구글드라이브 백업 payload ----
   scope: report(보고서 내용만) / text(글 기록까지) / all(음성까지, 파일은 네이티브가 zip에 넣음)
   모델 파일은 어떤 범위에도 들어가지 않는다. */
function drivePayload(state, scope, now) {
  scope = ['report','text','all'].indexOf(scope) >= 0 ? scope : 'report';
  var lectures = (state.lectures || []).map(function(l) {
    if (scope === 'report') {
      return {id: l.id, folderId: l.folderId, title: l.title, date: l.date,
        durationMs: l.durationMs || 0, summary: l.summary || '',
        summaryEdited: !!l.summaryEdited,
        keywords: l.keywords || []};
    }
    var copy = JSON.parse(JSON.stringify(l));
    if (scope === 'text') { copy.audioFile = ''; }
    return copy;
  });
  return {app: 'lecture-saegim', kind: 'drive-backup', version: 1,
    scope: scope, exportedAt: now || Date.now(),
    state: {folders: JSON.parse(JSON.stringify(state.folders || [])),
      lectures: lectures,
      settings: {backupScope: scope}}};
}
/* 드라이브 백업을 지금 기록과 합친다. 같은 id는 백업 쪽을 우선하되,
   백업에 없는 내용(음성 파일, 보고서 범위 백업의 스크립트·메모·손글씨)은
   지금 기록 것을 지우지 않는다. 설정(테마·글꼴)은 지금 것을 유지한다. */
function mergeDriveState(local, incoming) {
  var out = JSON.parse(JSON.stringify(local));
  var folderIdx = {};
  out.folders.forEach(function(f, i){ folderIdx[f.id] = i; });
  (incoming.folders || []).forEach(function(f) {
    if (folderIdx[f.id] == null) { folderIdx[f.id] = out.folders.length; out.folders.push(JSON.parse(JSON.stringify(f))); }
    else {
      var cur = out.folders[folderIdx[f.id]];
      if (f.name) cur.name = f.name;
      if (f.color) cur.color = f.color;
      if (typeof f.terms === 'string' && f.terms) cur.terms = f.terms;
    }
  });
  var lecIdx = {};
  out.lectures.forEach(function(l, i){ lecIdx[l.id] = i; });
  (incoming.lectures || []).forEach(function(l) {
    if (lecIdx[l.id] == null) {
      var added = JSON.parse(JSON.stringify(l));
      added.memos = added.memos || []; added.pages = added.pages || [];
      added.segments = added.segments || []; added.keywords = added.keywords || [];
      added.bookmarks = added.bookmarks || [];
      if (typeof added.manualScript !== 'string') added.manualScript = '';
      if (typeof added.summary !== 'string') added.summary = '';
      if (!added.audioFile) added.audioDeleted = false;
      lecIdx[l.id] = out.lectures.length; out.lectures.push(added);
    } else {
      var cur = out.lectures[lecIdx[l.id]];
      ['folderId','title','date','durationMs','summary','summaryEdited','keywords'].forEach(function(k){
        if (l[k] != null && l[k] !== '') cur[k] = JSON.parse(JSON.stringify(l[k]));
      });
      if (l.segments && l.segments.length) cur.segments = JSON.parse(JSON.stringify(l.segments));
      if (l.memos && l.memos.length) cur.memos = JSON.parse(JSON.stringify(l.memos));
      if (l.pages && l.pages.length) cur.pages = JSON.parse(JSON.stringify(l.pages));
      if (l.bookmarks && l.bookmarks.length) cur.bookmarks = JSON.parse(JSON.stringify(l.bookmarks));
      if (typeof l.manualScript === 'string' && l.manualScript) cur.manualScript = l.manualScript;
      if (l.audioFile) { cur.audioFile = l.audioFile; cur.audioDeleted = false; }
      if (l.asr) cur.asr = JSON.parse(JSON.stringify(l.asr));
    }
  });
  return out;
}

/* ---- Muse 연동(lecture-sync) payload ----
   scope: summary(요약만, 기본) / script(스크립트 구간·메모 시간순까지).
   음성 파일과 손글씨 그림은 어떤 범위에도 들어가지 않는다.
   손글씨는 확정 페이지의 시간 표시만 메모 시간순에 함께 보낸다. */
function lectureSyncPayload(state, scope, appVersion) {
  scope = scope === 'script' ? 'script' : 'summary';
  var folderName = {};
  (state.folders || []).forEach(function(f) { folderName[f.id] = f.name || ''; });
  var lectures = (state.lectures || []).slice()
    .sort(function(a, b) { return (b.date || 0) - (a.date || 0); })
    .map(function(l) {
      var parsed = parseSummary(l.summary);
      var out = {
        folder: folderName[l.folderId] || '',
        title: l.title || '제목 없는 강의',
        date: l.date ? fmtDate(l.date).slice(0, 10) : '',
        durationSec: Math.round((l.durationMs || 0) / 1000),
        overview: parsed.overview || '',
        core: parsed.core || [],
        examPoints: parsed.exam || [],
        keywords: (l.keywords && l.keywords.length) ? l.keywords.slice() : (parsed.keywords || [])
      };
      if (scope === 'script') {
        out.segments = normalizeSegments(l.segments).map(function(g) {
          return {tSec: Math.round(g.startMs / 100) / 10, text: g.text};
        });
        out.memos = memoHandTimeline(l).map(function(item) {
          return {tSec: item.t != null ? Math.round(item.t / 100) / 10 : null,
            kind: item.kind === 'hand' ? 'hand' : 'memo', text: item.text};
        });
        if (l.manualScript && String(l.manualScript).trim()) {
          out.manualScript = String(l.manualScript);
        }
      }
      return out;
    });
  return {version: 1, scope: scope, appVersion: appVersion || '',
    folders: (state.folders || []).map(function(f) { return {name: f.name || ''}; }),
    lectures: lectures};
}

/* 녹음을 다른 폴더로 옮긴다. 데이터 구조는 그대로 folderId만 바꾼다.
   옮겨졌으면 true, 같은 폴더거나 없으면 false. */
function moveLectureToFolder(state, lectureId, folderId) {
  var folders = (state && state.folders) || [];
  var lectures = (state && state.lectures) || [];
  var folder = folders.find(function(f) { return f.id === folderId; });
  var lec = lectures.find(function(l) { return l.id === lectureId; });
  if (!folder || !lec || lec.folderId === folderId) return false;
  lec.folderId = folderId;
  return true;
}

var Core = {
  BUNDLED_FONTS: BUNDLED_FONTS, DOWNLOAD_FONTS: DOWNLOAD_FONTS,
  STICKERS: STICKERS, PAPERS: PAPERS, EXPORT_FORMATS: EXPORT_FORMATS,
  normalizeExportFormats: normalizeExportFormats,
  fmtTime: fmtTime, fmtDate: fmtDate, escXml: escXml, escHtml: escHtml, uid: uid,
  summaryDraft: summaryDraft, crc32: crc32, zipStore: zipStore, utf8: utf8,
  bytesToBase64: bytesToBase64, base64ToBytes: base64ToBytes,
  buildTxt: buildTxt, buildDocx: buildDocx, buildHwpx: buildHwpx,
  buildPdfFromJpegs: buildPdfFromJpegs, lectureSections: lectureSections,
  pageHasContent: pageHasContent, pageConfirmed: pageConfirmed,
  pageIsTemp: pageIsTemp, exportPages: exportPages,
  normalizeSegments: normalizeSegments, segmentsToText: segmentsToText,
  scriptTextOf: scriptTextOf, lastSegmentEndMs: lastSegmentEndMs,
  upsertSegment: upsertSegment, buildAsrPrompt: buildAsrPrompt,
  examCandidates: examCandidates, lectureTimeline: lectureTimeline,
  parseSummary: parseSummary, reportStats: reportStats,
  memoHandTimeline: memoHandTimeline,
  drivePayload: drivePayload, mergeDriveState: mergeDriveState,
  lectureSyncPayload: lectureSyncPayload,
  moveLectureToFolder: moveLectureToFolder
};
if (typeof module !== 'undefined' && module.exports) module.exports = Core;
global.Core = Core;
})(typeof window !== 'undefined' ? window : globalThis);
