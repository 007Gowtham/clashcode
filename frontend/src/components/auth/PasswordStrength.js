'use client';

/** Same rules as the backend PasswordPolicy: 8–72 characters with at least one letter and one number. */
export function passwordProblem(pw) {
  if (!pw || pw.length < 8) return 'Use at least 8 characters.';
  if (new TextEncoder().encode(pw).length > 72) return 'Keep it under 72 characters.';
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return 'Mix in at least one letter and one number.';
  return '';
}

/** 0–4 score: length 8+, 12+, mixed case, digit or symbol. */
function passwordScore(pw) {
  if (!pw) return 0;
  let score = 0;
  if (pw.length >= 8) score++;
  if (pw.length >= 12) score++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score++;
  if (/\d/.test(pw) && /[^A-Za-z0-9]/.test(pw)) score++;
  else if (/\d/.test(pw) || /[^A-Za-z0-9]/.test(pw)) score += 0.5;
  return Math.min(4, Math.floor(score));
}

const STRENGTH = [
  { label: 'Too short', color: 'bg-[#E4E7EC]', text: 'text-[#9AA0AE]' },
  { label: 'Weak', color: 'bg-[#EC4B67]', text: 'text-[#EC4B67]' },
  { label: 'Okay', color: 'bg-[#F2845F]', text: 'text-[#F2845F]' },
  { label: 'Good', color: 'bg-[#22B39B]', text: 'text-[#22B39B]' },
  { label: 'Strong', color: 'bg-[#0866FF]', text: 'text-[#0866FF]' },
];

/** Segmented strength bar plus the first rule the password still breaks. */
export function PasswordStrength({ password }) {
  const problem = password ? passwordProblem(password) : '';
  const score = !password || password.length < 8 ? 0 : Math.max(1, passwordScore(password));
  const meta = STRENGTH[problem && password.length >= 8 ? 1 : score];
  return (
    <div className="space-y-1">
      <div className="flex items-center gap-3 pt-0.5">
        <div className="flex flex-1 gap-1.5">
          {[1, 2, 3, 4].map((i) => (
            <span
              key={i}
              className={`h-1.5 flex-1 rounded-full transition-colors duration-200 ${i <= (problem ? Math.min(score, 1) : score) ? meta.color : 'bg-[#EEF1F5]'}`}
            />
          ))}
        </div>
        <span className={`text-[12.5px] font-medium w-20 text-right ${meta.text}`}>{password ? meta.label : ''}</span>
      </div>
      {password && problem && <p className="text-[12.5px] text-[#9AA0AE]">{problem}</p>}
    </div>
  );
}

export default PasswordStrength;
