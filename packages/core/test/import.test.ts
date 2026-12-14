import { describe, expect, it } from 'vitest';
import { parseImport, parseGift, parseCsv } from '../src';

function aikenFile(n: number, broken: Set<number>) {
  const out: string[] = [];
  for (let i = 1; i <= n; i++) {
    if (!broken.has(i)) out.push(`Question ${i}?`, 'A. one', 'B. two', 'C. three', 'ANSWER: B', '');
    else if (i % 5 === 0) out.push(`Question ${i}?`, 'A. one', 'B. two', '');            // missing ANSWER
    else if (i % 5 === 1) out.push(`Question ${i}?`, 'A. one', 'B. two', 'ANSWER: D', ''); // answer not an option
    else if (i % 5 === 2) out.push(`Question ${i}?`, 'A. one', 'C. two', 'ANSWER: A', ''); // out of order
    else if (i % 5 === 3) out.push(`Question ${i}?`, 'A. only', 'ANSWER: A', '');          // too few
    else out.push(`Question ${i}?`, 'A. same', 'B. same', 'ANSWER: A', '');                // duplicate options
  }
  return out.join('\n');
}

describe('aiken', () => {
  it('imports 95 of 100 and reports 5 with line numbers', () => {
    const broken = new Set([10, 21, 42, 63, 84]);
    const r = parseImport('aiken', aikenFile(100, broken));
    expect(r.questions).toHaveLength(95);
    expect(r.errors).toHaveLength(5);
    expect(r.errors.map((e) => e.error_code).sort()).toEqual(['ANSWER_NOT_AN_OPTION', 'INVALID_QUESTION', 'MISSING_ANSWER', 'OPTION_OUT_OF_ORDER', 'TOO_FEW_OPTIONS'].sort());
    for (const e of r.errors) expect(e.line_number).toBeGreaterThan(0);
    const q10 = r.errors.find((e) => e.error_code === 'MISSING_ANSWER')!;
    expect(q10.line_number).toBe(9 * 6 + 3); // question 10 starts at line 55; its last line is 57
  });
});

describe('gift', () => {
  it('parses the common shapes', () => {
    const r = parseGift(`// comment
::Q1:: Capital of France? { =Paris ~Lyon ~Nice }

2 + 2 = 4 {T}

Value of pi? {#3.14:0.01}

Name a primary colour { =red =blue =yellow }

Pick the primes { =2 =3 ~4 }

Explain paging. {}`);
    expect(r.errors).toEqual([]);
    expect(r.questions.map((q) => q.draft.type)).toEqual(['mcq_single', 'true_false', 'numeric', 'short_answer', 'mcq_multi', 'long_answer']);
    expect(r.questions[0]!.draft.stem).toBe('Capital of France?');
    expect(r.questions[0]!.draft.key.correct).toEqual([0]);
    expect(r.questions[2]!.draft.key).toEqual({ numeric_value: 3.14, numeric_tolerance: 0.01 });
  });
  it('reports a block with no correct answer', () => {
    const r = parseGift('Which? { ~a ~b }');
    expect(r.errors[0]?.error_code).toBe('NO_CORRECT_ANSWER');
  });
});

describe('csv', () => {
  it('parses quoted, multi-line cells', () => {
    const r = parseCsv(`type,stem,option_a,option_b,option_c,correct,marks
mcq_single,"Which, of these?",a,b,c,B,2
mcq_multi,"Line one
line two",x,y,z,A;C,1
numeric,g on Earth,,,,9.81:0.05,1
true_false,Sky is blue,,,,True,1
mcq_single,Bad,a,b,,Q,1`);
    expect(r.questions).toHaveLength(4);
    expect(r.questions[0]!.draft).toMatchObject({ stem: 'Which, of these?', default_marks: 2, key: { correct: [1] } });
    expect(r.questions[1]!.draft.key.correct).toEqual([0, 2]);
    expect(r.questions[2]!.draft.key.numeric_value).toBe(9.81);
    expect(r.errors[0]).toMatchObject({ line_number: 7, error_code: 'BAD_CORRECT' });
  });
});
