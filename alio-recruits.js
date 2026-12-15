// Supabase alio_recruits 연결 전 임시 목록. 진행중 청년인턴(체험형)만 담습니다.
// 갱신: node scripts/crawl-alio.mjs
const ALIO_RECRUITS = [
  {
    "id": "ALIO-308089",
    "title": "청년인턴 채용공고[261215]",
    "organization": "국립암센터",
    "location": "경기",
    "employment_type": "청년인턴(체험형)",
    "registered_date": "2026.12.15",
    "deadline": "2026.12.30",
    "detail_url": "https://job.alio.go.kr/recruitview.do?idx=308089"
  },
  {
    "id": "ALIO-308062",
    "title": "2026년 하반기 체험형 청년인턴(인턴행정원) 공개채용",
    "organization": "선박해양플랜트연구소",
    "location": "울산 외 1",
    "employment_type": "청년인턴(체험형)",
    "registered_date": "2026.12.14",
    "deadline": "2026.12.28",
    "detail_url": "https://job.alio.go.kr/recruitview.do?idx=308062"
  },
  {
    "id": "ALIO-308050",
    "title": "[부산보훈병원] 청년인턴(체험형-일반 간호조무사) 긴급채용공고",
    "organization": "한국보훈복지의료공단",
    "location": "부산",
    "employment_type": "청년인턴(체험형)",
    "registered_date": "2026.12.14",
    "deadline": "2026.12.24",
    "detail_url": "https://job.alio.go.kr/recruitview.do?idx=308050"
  },
  {
    "id": "ALIO-308041",
    "title": "[인천병원] 2026년도 하반기 청년(체험형)인턴 일반전형 채용 공고",
    "organization": "근로복지공단",
    "location": "인천",
    "employment_type": "청년인턴(체험형)",
    "registered_date": "2026.12.14",
    "deadline": "2026.12.21",
    "detail_url": "https://job.alio.go.kr/recruitview.do?idx=308041"
  },
  {
    "id": "ALIO-308038",
    "title": "한국형사·법무정책연구원 2026년도 제14차 채용공고[청년인턴, 취업지원대상자 제한경쟁]",
    "organization": "한국형사·법무정책연구원",
    "location": "서울",
    "employment_type": "청년인턴(체험형)",
    "registered_date": "2026.12.14",
    "deadline": "2026.12.28",
    "detail_url": "https://job.alio.go.kr/recruitview.do?idx=308038"
  },
  {
    "id": "ALIO-308007",
    "title": "우체국금융개발원 2027년 1차 공개채용 공고",
    "organization": "(재)우체국금융개발원",
    "location": "서울 외 3",
    "employment_type": "청년인턴(체험형)",
    "registered_date": "2026.12.10",
    "deadline": "2026.12.24",
    "detail_url": "https://job.alio.go.kr/recruitview.do?idx=308007"
  },
  {
    "id": "ALIO-308000",
    "title": "[에너지경제연구원] 공공기관 청년인턴(장애인제한경쟁) 채용 공고(운영지원팀)",
    "organization": "에너지경제연구원",
    "location": "울산",
    "employment_type": "청년인턴(체험형)",
    "registered_date": "2026.12.10",
    "deadline": "2026.12.28",
    "detail_url": "https://job.alio.go.kr/recruitview.do?idx=308000"
  },
  {
    "id": "ALIO-307923",
    "title": "대한법률구조공단 평택출장소 청년인턴 공개경쟁 채용시험 공고",
    "organization": "대한법률구조공단",
    "location": "경기",
    "employment_type": "청년인턴(체험형)",
    "registered_date": "2026.12.09",
    "deadline": "2026.12.24",
    "detail_url": "https://job.alio.go.kr/recruitview.do?idx=307923"
  },
  {
    "id": "ALIO-307971",
    "title": "[한국장애인고용공단 본부 고용환경부 BF인증팀] 2026년 기간제 근로자(체험형 청년인턴) 채용공고",
    "organization": "한국장애인고용공단",
    "location": "경기",
    "employment_type": "청년인턴(체험형)",
    "registered_date": "2026.12.09",
    "deadline": "2026.12.16",
    "detail_url": "https://job.alio.go.kr/recruitview.do?idx=307971"
  },
  {
    "id": "ALIO-307975",
    "title": "2027년도 한국학중앙연구원 한국학대학원 교학실 청년인턴 채용 공고",
    "organization": "한국학중앙연구원",
    "location": "경기",
    "employment_type": "청년인턴(체험형)",
    "registered_date": "2026.12.09",
    "deadline": "2026.12.24",
    "detail_url": "https://job.alio.go.kr/recruitview.do?idx=307975"
  },
  {
    "id": "ALIO-307983",
    "title": "영상물등급위원회 2027년도 체험형 청년인턴(장애인) 채용 공고",
    "organization": "영상물등급위원회",
    "location": "부산",
    "employment_type": "청년인턴(체험형)",
    "registered_date": "2026.12.09",
    "deadline": "2026.12.23",
    "detail_url": "https://job.alio.go.kr/recruitview.do?idx=307983"
  },
  {
    "id": "ALIO-307948",
    "title": "[광주보훈병원] 청년인턴직(체험형) 직원 채용 공고",
    "organization": "한국보훈복지의료공단",
    "location": "전남광주",
    "employment_type": "청년인턴(체험형)",
    "registered_date": "2026.12.08",
    "deadline": "2026.12.18",
    "detail_url": "https://job.alio.go.kr/recruitview.do?idx=307948"
  },
  {
    "id": "ALIO-307925",
    "title": "(주)강원랜드 2027년 하이원 글로벌 아카데미 체험형인턴 모집 공고",
    "organization": "(주)강원랜드",
    "location": "서울",
    "employment_type": "청년인턴(체험형)",
    "registered_date": "2026.12.08",
    "deadline": "2026.12.22",
    "detail_url": "https://job.alio.go.kr/recruitview.do?idx=307925"
  },
  {
    "id": "ALIO-307914",
    "title": "[순천병원] 2026년도 하반기 청년(체험형)인턴 일반전형 채용 공고",
    "organization": "근로복지공단",
    "location": "전남광주",
    "employment_type": "청년인턴(체험형)",
    "registered_date": "2026.12.08",
    "deadline": "2026.12.15",
    "detail_url": "https://job.alio.go.kr/recruitview.do?idx=307914"
  },
  {
    "id": "ALIO-307913",
    "title": "[순천병원] 2026년도 하반기 청년(체험형)인턴 장애전형 채용 공고",
    "organization": "근로복지공단",
    "location": "전남광주",
    "employment_type": "청년인턴(체험형)",
    "registered_date": "2026.12.08",
    "deadline": "2026.12.15",
    "detail_url": "https://job.alio.go.kr/recruitview.do?idx=307913"
  },
  {
    "id": "ALIO-307910",
    "title": "2026년 제4차 청년인턴(장애인 제한경쟁) 채용 공고",
    "organization": "한국행정연구원",
    "location": "서울",
    "employment_type": "청년인턴(체험형)",
    "registered_date": "2026.12.08",
    "deadline": "2026.12.22",
    "detail_url": "https://job.alio.go.kr/recruitview.do?idx=307910"
  },
  {
    "id": "ALIO-307899",
    "title": "[중앙보훈병원] 2027년 상반기 체험형 청년인턴(장애예술인, 든든동행파트너) 채용공고",
    "organization": "한국보훈복지의료공단",
    "location": "서울",
    "employment_type": "청년인턴(체험형)",
    "registered_date": "2026.12.07",
    "deadline": "2026.12.17",
    "detail_url": "https://job.alio.go.kr/recruitview.do?idx=307899"
  },
  {
    "id": "ALIO-307898",
    "title": "[중앙보훈병원] 2027년 체험형 청년인턴(행정) 채용공고",
    "organization": "한국보훈복지의료공단",
    "location": "서울",
    "employment_type": "청년인턴(체험형)",
    "registered_date": "2026.12.07",
    "deadline": "2026.12.17",
    "detail_url": "https://job.alio.go.kr/recruitview.do?idx=307898"
  },
  {
    "id": "ALIO-307880",
    "title": "[한국환경연구원] 2026년 제19차 인턴직 채용공고",
    "organization": "한국환경연구원",
    "location": "세종",
    "employment_type": "청년인턴(체험형)",
    "registered_date": "2026.12.07",
    "deadline": "2026.12.22",
    "detail_url": "https://job.alio.go.kr/recruitview.do?idx=307880"
  },
  {
    "id": "ALIO-307838",
    "title": "대외경제정책연구원(KIEP) 청년인턴(학술정보팀) 채용 공고",
    "organization": "대외경제정책연구원",
    "location": "세종",
    "employment_type": "청년인턴(체험형)",
    "registered_date": "2026.12.04",
    "deadline": "2026.12.18",
    "detail_url": "https://job.alio.go.kr/recruitview.do?idx=307838"
  },
  {
    "id": "ALIO-307834",
    "title": "2026년 제16차 청년인턴(장애인 제한경쟁-행정지원) 채용 공고",
    "organization": "경북대학교치과병원",
    "location": "대구",
    "employment_type": "청년인턴(체험형)",
    "registered_date": "2026.12.04",
    "deadline": "2026.12.18",
    "detail_url": "https://job.alio.go.kr/recruitview.do?idx=307834"
  },
  {
    "id": "ALIO-307722",
    "title": "[대구보훈병원] 청년인턴(보건) 채용 공고",
    "organization": "한국보훈복지의료공단",
    "location": "대구",
    "employment_type": "청년인턴(체험형)",
    "registered_date": "2026.12.02",
    "deadline": "2026.12.16",
    "detail_url": "https://job.alio.go.kr/recruitview.do?idx=307722"
  },
  {
    "id": "ALIO-307881",
    "title": "(수정) [한국환경연구원] 2026년 제18차 인턴직 채용공고",
    "organization": "한국환경연구원",
    "location": "세종",
    "employment_type": "청년인턴(체험형)",
    "registered_date": "2026.12.02",
    "deadline": "2026.12.17",
    "detail_url": "https://job.alio.go.kr/recruitview.do?idx=307881"
  },
  {
    "id": "ALIO-307771",
    "title": "한국원자력안전기술원 2027년 1차 청년인턴(장애) 공개채용 공고",
    "organization": "한국원자력안전기술원",
    "location": "대전",
    "employment_type": "청년인턴(체험형)",
    "registered_date": "2026.11.30",
    "deadline": "2026.12.15",
    "detail_url": "https://job.alio.go.kr/recruitview.do?idx=307771"
  },
  {
    "id": "ALIO-307616",
    "title": "한국원자력안전기술원 2027년 1차 청년인턴 공개채용 공고",
    "organization": "한국원자력안전기술원",
    "location": "대전",
    "employment_type": "청년인턴(체험형)",
    "registered_date": "2026.11.30",
    "deadline": "2026.12.15",
    "detail_url": "https://job.alio.go.kr/recruitview.do?idx=307616"
  },
  {
    "id": "ALIO-302097",
    "title": "2026년 하반기 체험형 청년인턴(장애인 전형) 모집",
    "organization": "대한무역투자진흥공사",
    "location": "서울 외 13",
    "employment_type": "청년인턴(체험형)",
    "registered_date": "2026.07.01",
    "deadline": "2026.12.31",
    "detail_url": "https://job.alio.go.kr/recruitview.do?idx=302097"
  }
];
