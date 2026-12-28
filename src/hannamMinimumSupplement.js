// 한남대 2028 시행계획 4쪽은 모집인원, 8쪽은 학생부교과 일반전형의 최저 근거다.
// 원자료에 추가하면 같은 유형의 다른 전형도 공통 규칙으로 인식될 수 있어
// 이미 선택된 전형에만 보완 정보를 반환한다. 등록·저장 자료는 건드리지 않는다.
const source = '한남대학교 2028학년도 대학입학전형 시행계획';
const sourceUrl = 'https://ibsi.hannam.ac.kr/adms5/intoschool/5_1_view.asp?p_board_idx=21924';
const compact = value => String(value ?? '').normalize('NFKC').replace(/\s/g, '');
const units = ['사회과학대학자유전공학부', '사회복지학과'];
const isHannam = value => /^한남대(?:학교)?$/.test(compact(value));
const hasSource = name => /^한남대(?:학교)?(?:$|[(\/])/.test(compact(name));

export function hannamMinimumSupplement({ target, student, data }) {
  if (Number(student?.admissionYear) !== 2028 || !isHannam(target?.university)) return null;
  if ((target.admissionYear && Number(target.admissionYear) !== 2028)
    || (target.season && compact(target.season) !== '수시')
    || !['', '대전', '대전광역시'].includes(compact(target.region))
    || !['', '단일', '대전', '본교'].includes(compact(target.campus))) return null;
  const department = compact(target.department);
  if (!units.includes(department)) return null;
  const type = compact(target.admissionType).replace(/^학생부/, '').replace(/전형$/, '');
  const track = compact(target.track).replace(/전형$/, '');
  const general = type === '교과' && track === '일반';
  const documents = type === '종합' && /^한남인재I?\(서류\)$/.test(track);
  const interview = type === '종합' && /^한남인재(?:II)?\(서류\+면접\)$/.test(track);
  if (!general && !documents && !interview) return null;

  // 운영 자료에 이미 해당 대학의 기준이 있으면, 미매칭이나 검토 상태도 덮지 않는다.
  if (student.minimumCatalogRows?.some(row => hasSource(row.university))
    || student.minimumRows?.some(row => hasSource(row.university))
    || data?.minimums?.some(row => hasSource(Array.isArray(row) ? row[1] : row.university))) return null;

  const allocated = documents && department === '사회복지학과';
  const label = general ? '수능최저 없음' : allocated ? '최저 별도 확인' : '모집인원 확인';
  const reason = general ? '학생부교과 일반전형은 수능최저학력기준이 없습니다. 최종 모집요강을 확인하세요.'
    : allocated ? '한남인재Ⅰ(서류)의 최저 기준은 시행계획에 별도로 명시되지 않았습니다. 모집요강을 확인하세요.'
    : '시행계획에 이 모집단위의 해당 전형 모집인원이 표시되지 않았습니다. 모집요강에서 모집 여부와 최저 기준을 확인하세요.';
  const page = '4·8';
  const id = 'HNU-2028-' + units.indexOf(department) + (general ? '-general' : documents ? '-documents' : '-interview');
  const minimum = {
    schema: 'KD_MINIMUM_V1', id, sourceId: 'HNU-2028-21924', source, sourceUrl, page,
    university: '한남대', season: '수시', admissionYear: 2028, scopeType: '학과', department,
    admissionType: type, track: target.track, ruleType: general ? '없음' : '',
    reviewStatus: general ? '계산가능' : '검토필요', reviewReason: general ? '' : reason,
    ruleText: general ? '대학수학능력시험 최저학력기준 없음' : label,
  };
  return { minimum, evaluation: {
    status: general ? 'no-minimum' : 'manual', satisfied: null, linkCode: 'hannam-2028',
    label, reason, ruleId: id, ruleText: minimum.ruleText, source: source + ' · ' + page + '쪽', sourceUrl, year: 2028,
  }};
}
