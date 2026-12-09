'use client';

import { useState } from 'react';

const MAX_CV_BYTES = 4 * 1024 * 1024; // Vercel's request-body ceiling is 4.5 MB

type State =
  | 'idle'
  | 'busy'
  | 'ok'
  | 'dup'
  | 'closed'
  | 'gone'
  | 'invalid'
  | 'notpdf'
  | 'toolarge'
  | 'offline';

const MESSAGES: Record<Exclude<State, 'idle' | 'busy'>, string> = {
  ok: 'Signup received. Check your inbox: we have sent you a confirmation.',
  dup: 'That address is already signed up for this event.',
  // Signups can close between the page being served and the form being
  // submitted, so this is a real state a real person will see, not a
  // defensive branch: the room filling up while someone types is exactly
  // when it happens.
  closed: 'Event applications are now closed. Join the mailing list and we will tell you about the next one.',
  gone: 'This event is no longer listed. Please check the events page.',
  invalid: 'Something in the form was rejected. Please check each field and try again.',
  toolarge: 'That CV is over 4 MB. Please export a smaller PDF.',
  notpdf: 'That CV is not a PDF. Please export it as a PDF and try again.',
  // Never "email us your CV": that sent people round the form, and a
  // CV by email is one more copy outside the 30-day retention.
  offline: 'Something went wrong sending the form. Please try again in a few minutes.',
};

// The qualification, not the year of study: an event guest list is
// sorted by what someone will hold and when, and "3rd year" does not say
// whether that is a BA or the third year of an MMath.
const QUALIFICATIONS = [
  'BA',
  'BSc',
  'MMath',
  'MEng',
  'MPhys',
  'MComp',
  'MSc',
  'MPhil',
  'MBA',
  'DPhil / PhD',
  'Other',
];

export default function EventSignupForm({ event }: { event: string }) {
  const [state, setState] = useState<State>('idle');

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const cv = (form.elements.namedItem('cv') as HTMLInputElement).files?.[0];
    if (cv && cv.size > MAX_CV_BYTES) {
      setState('toolarge');
      return;
    }
    setState('busy');
    try {
      const res = await fetch('/api/event-signup', { method: 'POST', body: new FormData(form) });
      if (res.ok) setState('ok');
      else if (res.status === 409) {
        // Two different 409s: already on the list, or the door just shut.
        const why = await res.json().catch(() => ({}));
        setState(why?.error === 'signups_closed' ? 'closed' : 'dup');
      } else if (res.status === 404) setState('gone');
      else if (res.status === 413) setState('toolarge');
      else if (res.status === 400) {
        // The proxy says `error`, the API (FastAPI) says `detail`.
        const why = await res.json().catch(() => ({}));
        setState((why?.error ?? why?.detail) === 'cv_not_pdf' ? 'notpdf' : 'invalid');
      }
      else setState('offline');
    } catch {
      setState('offline');
    }
  }

  if (state === 'ok') {
    return (
      <div>
        <p className="form-status ok">{MESSAGES.ok}</p>
        <p className="form-note">
          Please add oqts@oqts.org to your contacts, or mark it as a safe
          sender. Invitations go out in one batch and a university mail filter
          is the most common reason one is never seen.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={submit}>
      <input type="hidden" name="event" value={event} />
      <div className="grid g2">
        <label className="field">
          <span>Full name</span>
          <input name="name" required autoComplete="name" />
        </label>
        <label className="field">
          <span>University email address</span>
          <input
            name="uni_email"
            type="email"
            required
            inputMode="email"
            placeholder="first.last@college.ox.ac.uk"
            pattern=".*\.ac\.uk\s*"
            title="A UK university address ending in .ac.uk"
          />
        </label>
        <label className="field">
          <span>Degree subject</span>
          <input name="degree_subject" required placeholder="e.g. Mathematics and Statistics" />
        </label>
        <label className="field">
          <span>Degree qualification</span>
          <select name="degree_level" required defaultValue="">
            <option value="" disabled>
              Select qualification
            </option>
            {QUALIFICATIONS.map((q) => (
              <option key={q} value={q}>{q}</option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Expected graduation</span>
          {/* Month, not a full date: nobody knows the day, and asking for
              one invites invention.

              Firefox does not implement type="month" and silently renders
              a plain text box, so without the pattern and placeholder a
              Firefox user types "June 2027", the server rejects it, and
              the form blames them for a field it never explained. The
              pattern is ignored by browsers that DO implement the month
              picker, so it costs those nothing. */}
          <input
            name="graduation_month"
            type="month"
            required
            placeholder="YYYY-MM"
            pattern="\d{4}-(0[1-9]|1[0-2])"
            title="Year and month, for example 2027-06"
          />
        </label>
      </div>
      <label className="field">
        <span>CV (PDF, up to 4 MB)</span>
        <input name="cv" type="file" accept="application/pdf" required />
      </label>
      {/* This paragraph is the promise the platform is then held to, so
          it says what actually happens and nothing more. It used to read
          "We do not pass it to sponsors", which stopped being true when
          the committee decided the CV bank should be able to include
          event signups: most people attach a CV here because they want
          it seen by the firms in the room. The retention line is
          unchanged and is still enforced by deploy/retention.sh. */}
      <p className="form-note">
        We store what you submit here, including your CV, to select people
        for oversubscribed events, and we delete it within 30 days of the
        event.
        We may share it with the sponsors who support the society, which is
        usually why people attach one. If you would rather we did not, or you
        want your data removed at any point, email oqts@oqts.org and we will.
        If you later join the society you can also add your CV to the CV book
        from your member account.
      </p>
      <button className="btn" type="submit" disabled={state === 'busy'}>
        {state === 'busy' ? 'Submitting…' : 'Request a place'}
      </button>
      {state !== 'idle' && state !== 'busy' && (
        <p className={`form-status ${state === 'dup' || state === 'closed' ? '' : 'err'}`}>
          {MESSAGES[state]}
        </p>
      )}
    </form>
  );
}
