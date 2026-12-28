import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveMinimumLink, hannamMinimumSupplement, comparisonTrackKey } from '../src/admissionComparison.js';
import { evaluateCatalogMinimum, validateMinimumRow } from '../src/minimumCatalog.js';
import { universityIdentityKey } from '../src/universityIdentity.js';

const social = '사회과학대학자유전공학부';
const welfare = '사회복지학과';
const student = {admissionYear:2028};
const target = {university:'한남대', region:'대전', department:welfare, admissionType:'교과', track:'일반'};
const evaluateMinimum = () => ({status:'manual', reason:'학교 자료 확인'});
const resolve = (overrides = {}) => resolveMinimumLink({target, student, identity:universityIdentityKey, evaluateMinimum, ...overrides});

test('시행계획 4·8쪽의 2028 한남대 수시 일반 교과는 확인한 두 학과에만 적용한다', () => {
  for (const department of [social, welfare]) {
    for (const track of ['일반', '일반전형']) {
      const {minimum, evaluation} = resolve({target:{...target, university:'한남대학교', department, track}});
      assert.equal(evaluation.status, 'no-minimum');
      assert.equal(evaluation.year, 2028);
      assert.equal(evaluation.satisfied, null);
      assert.match(evaluation.source, /한남대학교 2028.*4·8쪽/);
      assert.equal(new URL(evaluation.sourceUrl).hostname, 'ibsi.hannam.ac.kr');
      assert.deepEqual(validateMinimumRow(minimum), []);
      assert.equal(evaluateCatalogMinimum(minimum, student).status, 'no-minimum');
    }
  }
});

test('종합에는 적용 여부를 추정하지 않고 모집인원 표기와 별도 확인 사유를 구분한다', () => {
  for (const department of [social, welfare]) {
    for (const track of ['한남인재(서류)', '한남인재Ⅰ(서류)전형', '한남인재(서류+면접)', '한남인재Ⅱ(서류+면접)전형']) {
      const {minimum, evaluation} = resolve({target:{...target, department, admissionType:'종합', track}});
      assert.equal(evaluation.status, 'manual');
      assert.equal(evaluation.satisfied, null);
      assert.equal(evaluation.label, department === welfare && !track.includes('면접') ? '최저 별도 확인' : '모집인원 확인');
      assert.match(evaluation.reason, /모집요강/);
      assert.deepEqual(validateMinimumRow(minimum), []);
      assert.equal(evaluateCatalogMinimum(minimum, student).status, 'manual');
    }
  }
});

test('학년도·모집시기·캠퍼스·대학·학과·전형 중 하나라도 다르면 적용하지 않는다', () => {
  for (const year of [2027,2029,null]) assert.equal(resolve({student:{admissionYear:year}}).evaluation.status, 'unlinked');
  for (const changes of [
    {season:'정시'}, {admissionYear:2027}, {campus:'서울'}, {region:'충남'},
    {university:'한남대(다른캠퍼스)'}, {university:'한남대학원대'}, {university:'남한대'},
    {department:'자유전공학부'}, {department:'전체'}, {department:'사회복지학부'}, {department:'아동복지학과'},
    {admissionType:'종합'}, {track:'지역인재교과우수자'}, {track:'교과'}, {track:''},
    {admissionType:'종합',track:'한남인재Ⅱ(서류)'}, {admissionType:'종합',track:'한남인재Ⅰ(서류+면접)'},
  ]) assert.equal(resolve({target:{...target,...changes}}).evaluation.status, 'unlinked', JSON.stringify(changes));
});

test('기존 자료·검토·충돌 판정은 보완 정보보다 우선하며 원본을 변경하지 않는다', () => {
  const existing = Object.freeze({...target, admissionYear:2028});
  const rows = Object.freeze([existing]);
  assert.equal(resolve({student:{...student, minimumRows:rows}}).minimum, existing);
  assert.equal(resolve({student:{...student, minimumRows:[existing,existing]}}).evaluation.linkCode, 'ambiguous');
  const prior = resolve().minimum;
  const review = {...prior,reviewStatus:'검토필요',reviewReason:'별도 확인'};
  assert.equal(resolve({student:{...student, minimumCatalogRows:[review]}}).evaluation.reason, '별도 확인');
  const navi = Object.freeze(['대전','한남대','교과','일반','인문',welfare]);
  assert.equal(resolve({data:{minimums:[navi]}}).minimum, navi);
  for (const override of [
    {student:{...student,minimumRows:[{...existing,track:'공통'}]}},
    {student:{...student,minimumCatalogRows:[{...review,reviewStatus:'사용안함'}]}},
    {data:{minimums:[['대전','한남대','교과','일반','인문','기타 학과']]}}
  ]) assert.equal(hannamMinimumSupplement({target,student,...override}),null);
});

test('일반·일반전형 접미사만 일치하고 동일 대학·학과·유형의 유일한 근거가 있는 경우 연결한다', () => {
  const stored = {...target, admissionYear:2028, university:'한남대학교', track:'일반전형'};
  const navi = ['대전','한남대','교과','일반전형','인문',welfare];
  assert.equal(resolve({student:{...student,minimumRows:[stored]}}).minimum, stored);
  assert.equal(resolve({data:{minimums:[navi]}}).minimum, navi);
  assert.equal(resolve({target:{...target,track:'일반전형'}, student:{...student,minimumRows:[target]}}).minimum,target);
  assert.notEqual(comparisonTrackKey('일반'), comparisonTrackKey('일반전형'));
  for (const changes of [
    {admissionYear:2027}, {season:'정시'}, {region:'충남'}, {university:'한남대(다른캠퍼스)'},
    {admissionType:'종합'}, {admissionType:'교과·종합'}, {department:'전체'}, {department:social},
    {department:welfare + ',기타학과'}, {track:'일반특별전형'},
  ]) assert.equal(resolve({student:{...student,minimumRows:[{...stored,...changes}]}}).evaluation.status,'unlinked',JSON.stringify(changes));
  for (const changes of [{campus:'서울'}, {season:'정시'}, {track:'종합(일반)'}]) {
    assert.equal(resolve({target:{...target,...changes},data:{minimums:[navi]}}).evaluation.status,'unlinked');
  }
  assert.equal(resolve({data:{minimums:[navi,navi]}}).evaluation.status,'unlinked');
  assert.equal(resolve({data:{minimums:[navi]},student:{...student,minimumRows:[stored]}}).evaluation.status,'unlinked');
  assert.equal(resolve({data:{minimums:[navi]},student:{...student,minimumRows:[target]}}).minimum,target);
});
