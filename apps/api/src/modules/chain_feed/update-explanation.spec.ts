import { changeLines } from './update-explanation';

describe('update explanation columns', () => {
  it('keeps well-formed change lines and drops the rest', () => {
    expect(
      changeLines([
        { text: ' 기준이 90%로 올라요. ', source: 1, evidence: 'at least 90%' },
        { text: '근거 없음', source: 1 },
        { text: '번호 이상', source: 0, evidence: 'x' },
        'line',
      ]),
    ).toEqual([{ text: '기준이 90%로 올라요.', source: 1, evidence: 'at least 90%' }]);
    expect(changeLines(null)).toEqual([]);
    expect(changeLines({ text: 'not a list' })).toEqual([]);
  });

});
