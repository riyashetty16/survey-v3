import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  STEPS, PROGRESS, Q1_OPTIONS, CITIES, Q4_OPTIONS, Q4_LAST, Q7_OPTIONS, Q7_LAST, Q7B_OPTIONS,
  Q8_OPTIONS, Q10_OPTIONS, CONSENT_TEXT,
} from './config.js';
import {
  getSettings, getResponses, upsertResponse, saveContact, phoneTaken, getDeviceId, uid,
  getDraftId, setDraftId, isDone, markDone, canStart, noteStart,
} from './lib/store.js';
import { shuffle, inr, lakh, deviceType } from './lib/util.js';

const WEEK = 7 * 24 * 3600 * 1000;
const NO_BACK = ['intro', 'q1', 'reveal', 'q5', 'thanks'];

function Logo() {
  return <img className="mark" src="/logo.png" alt="ARYS" width="118" height="160" />;
}

function BackIcon() {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9 14 4 9l5-5" />
      <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
    </svg>
  );
}

function Choice({ options, value, onPick }) {
  return (
    <div className="choices">
      {options.map((o) => {
        const id = typeof o === 'string' ? o : o.id;
        const label = typeof o === 'string' ? o : (o.label ?? o.id);
        return (
          <button key={id} type="button" className={'pill' + (value === id ? ' on' : '')} onClick={() => onPick(id)}>
            {label}
          </button>
        );
      })}
    </div>
  );
}

function CityPicker({ value, onChange }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef(null);
  const list = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const outside = (e) => { if (wrap.current && !wrap.current.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', esc);
    list.current?.scrollIntoView({ block: 'nearest' });
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);
  return (
    <div className="dd" ref={wrap}>
      <button type="button" className="dd-btn" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {value || 'Choose a city'}
      </button>
      {open && (
        <ul className="dd-list" role="listbox" ref={list}>
          {CITIES.map((c) => (
            <li key={c} role="option" aria-selected={value === c} className={value === c ? 'on' : ''}
              onClick={() => { onChange(c); setOpen(false); }}>
              {c}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Scale({ value, onPick, lo, hi }) {
  return (
    <>
      <div className="scale">
        {Array.from({ length: 11 }, (_, i) => (
          <button key={i} type="button" className={'pill num' + (value === i ? ' on' : '')} onClick={() => onPick(i)}>
            {i}
          </button>
        ))}
      </div>
      <div className="scale-ends">
        <span>0 {lo}</span>
        <span>10 {hi}</span>
      </div>
    </>
  );
}

function newResponse() {
  const params = new URLSearchParams(window.location.search);
  return {
    id: uid(),
    deviceId: getDeviceId(),
    status: 'started',
    startedAt: Date.now(),
    updatedAt: Date.now(),
    completedAt: null,
    durationSec: null,
    src: params.get('src') || '',
    device: deviceType(),
    geared: null,
    cls: null,
    step: 'q1',
    reached: ['q1'],
    answers: {},
    q9: { start: null, trail: [] },
    orders: {},
    timings: {},
    flags: [],
  };
}

function loadInitial() {
  if (isDone()) return { gate: 'done' };
  if (getSettings().paused) return { gate: 'paused' };
  const id = getDraftId();
  if (id) {
    const r = getResponses().find((x) => x.id === id);
    if (r && r.status !== 'completed' && Date.now() - r.updatedAt < WEEK) return { resume: r };
  }
  return { gate: null };
}

export default function Survey() {
  const settings = useMemo(getSettings, []);
  const init = useMemo(loadInitial, []);
  const [gate, setGate] = useState(init.gate || null);
  const [r, setR] = useState(init.resume || null);
  const [step, setStep] = useState(init.resume ? init.resume.step : 'intro');
  const rRef = useRef(r);
  const enteredAt = useRef(Date.now());
  const hp = useRef('');
  const nextHandler = useRef(null);

  const persist = useCallback((next) => {
    rRef.current = next;
    setR(next);
    if (hp.current) return; // honeypot tripped: keep nothing
    upsertResponse(next);
  }, []);

  // Close out time on the current screen and add it to the response.
  const closeTiming = (cur) => {
    const t = Date.now() - enteredAt.current;
    enteredAt.current = Date.now();
    return { ...cur.timings, [step]: (cur.timings[step] || 0) + t };
  };

  const update = useCallback((patch) => {
    const cur = rRef.current;
    persist({ ...cur, ...patch, updatedAt: Date.now() });
  }, [persist]);

  const go = (to, patch = {}) => {
    const cur = rRef.current;
    const reached = cur.reached.includes(to) ? cur.reached : [...cur.reached, to];
    persist({ ...cur, ...patch, timings: closeTiming(cur), step: to, reached, updatedAt: Date.now() });
    setStep(to);
    window.scrollTo(0, 0);
  };

  const advance = (patch = {}, answers = {}) => {
    const cur = rRef.current;
    const to = STEPS[STEPS.indexOf(step) + 1];
    const status = cur.status === 'started' && step !== 'q1' ? 'partial' : cur.status;
    go(to, { ...patch, status, answers: { ...cur.answers, ...answers } });
  };

  const setAnswer = (key, val) => {
    const cur = rRef.current;
    update({ answers: { ...cur.answers, [key]: val } });
  };

  const pickAndGo = (key, val, patch = {}) => {
    const cur = rRef.current;
    const answers = { ...cur.answers, [key]: val };
    update({ ...patch, answers });
    setTimeout(() => advance({ ...patch }, { [key]: val }), 180);
  };

  const back = () => {
    const cur = rRef.current;
    if (step === 'q9' && cur.q9.trail.length > 0) {
      update({ q9: { ...cur.q9, trail: cur.q9.trail.slice(0, -1) } });
      return;
    }
    const to = STEPS[STEPS.indexOf(step) - 1];
    go(to);
  };

  // Block browser Back while on the reveal page.
  useEffect(() => {
    if (step !== 'reveal') return undefined;
    window.history.pushState(null, '', window.location.href);
    const onPop = () => window.history.pushState(null, '', window.location.href);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [step]);

  // Enter moves on.
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== 'Enter' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'BUTTON') return;
      if (nextHandler.current) {
        e.preventDefault();
        nextHandler.current();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Build and persist an option order once per screen, reuse on back/resume.
  const orderFor = (key, build) => {
    const cur = rRef.current;
    if (cur.orders[key]) return cur.orders[key];
    const order = build();
    queueMicrotask(() => update({ orders: { ...rRef.current.orders, [key]: order } }));
    return order;
  };

  const start = () => {
    if (!canStart()) {
      setGate('limited');
      return;
    }
    noteStart();
    const fresh = newResponse();
    setDraftId(fresh.id);
    persist(fresh);
    enteredAt.current = Date.now();
    setStep('q1');
  };

  const finish = (contact) => {
    const cur = rRef.current;
    const now = Date.now();
    const durationSec = Math.round((now - cur.startedAt) / 1000);
    const flags = [...cur.flags];
    if (durationSec < 60) flags.push('fast_under_60s');
    if (contact && contact.phone && phoneTaken(contact.phone, cur.id)) flags.push('duplicate_phone');
    if (contact) saveContact({ responseId: cur.id, ...contact });
    markDone(cur.id);
    go('thanks', { status: 'completed', completedAt: now, durationSec, flags });
  };

  if (gate === 'done') return <Shell footer><Msg title="You've already answered." body="One response per device. Thank you." /></Shell>;
  if (gate === 'paused') return <Shell footer><Msg title="This survey is paused." body="Please check back soon." /></Shell>;
  if (gate === 'limited') return <Shell footer><Msg title="Too many attempts." body="Please try again in an hour." /></Shell>;

  const cls = r?.cls || '150-200';
  const vals = settings.values[cls] || settings.values['150-200'];
  const progress = (PROGRESS[step] / 10) * 100;
  const showBack = r && !NO_BACK.includes(step);

  nextHandler.current = null;

  let body = null;
  const a = r?.answers || {};

  if (step === 'intro') {
    nextHandler.current = start;
    body = (
      <>
        <Logo />
        <div className="grow" />
        <h1>10 questions. 3 minutes. We're building this for you.</h1>
        <button className="cta" onClick={start}>Start Survey</button>
        <div className="grow" />
      </>
    );
  }

  if (step === 'q1') {
    body = (
      <>
        <h1>What do you ride right now?</h1>
        <Choice
          options={Q1_OPTIONS}
          value={a.q1}
          onPick={(id) => {
            const o = Q1_OPTIONS.find((x) => x.id === id);
            pickAndGo('q1', id, { geared: o.geared, cls: o.cls });
          }}
        />
      </>
    );
  }

  if (step === 'q2') {
    const age = a.age ?? '';
    const n = Number(age);
    const valid = age !== '' && Number.isInteger(n) && n >= 16 && n <= 80;
    const next = () => valid && advance({}, { age: n, city: a.city || '' });
    nextHandler.current = next;
    body = (
      <>
        <h1>Quick one: your age, and where you live.</h1>
        <label className="field">
          <span>Age</span>
          <input type="number" inputMode="numeric" min="16" max="80" value={age} placeholder="16 to 80"
            onChange={(e) => setAnswer('age', e.target.value)} autoFocus />
        </label>
        {age !== '' && !valid && <p className="err">Enter an age between 16 and 80.</p>}
        <div className="field">
          <span>City (optional)</span>
          <CityPicker value={a.city || ''} onChange={(c) => setAnswer('city', c)} />
        </div>
        <button className="cta" disabled={!valid} onClick={next}>OK</button>
      </>
    );
  }

  if (step === 'q3') {
    body = (
      <>
        <h1>Your next bike: how likely is it to be electric?</h1>
        <Scale value={a.q3} onPick={(v) => pickAndGo('q3', v)} lo="never" hi="definitely" />
      </>
    );
  }

  if (step === 'q4') {
    const order = orderFor('q4', () => [...shuffle(Q4_OPTIONS), Q4_LAST]);
    body = (
      <>
        <h1>Be honest. What puts you off electric bikes?</h1>
        <Choice options={order} value={a.q4} onPick={(id) => pickAndGo('q4', id)} />
      </>
    );
  }

  if (step === 'reveal') {
    nextHandler.current = () => advance();
    body = (
      <div className="reveal">
        <h1>Now a different kind of electric motorcycle.</h1>
        <p>Pull the clutch. Drop the gear. Let go, and the bike hits.</p>
        <p>The surge, the shifts and the engine braking you love on a geared bike. Fully electric, instant torque, no fuel.</p>
        <p>Clutch and gears are two separate switches. Keep both, keep one, or switch both off and just twist and go.</p>
        <p>Same price as a plain electric bike. Same warranty.</p>
        <button className="cta" onClick={() => advance()}>Continue</button>
      </div>
    );
  }

  if (step === 'q5') {
    body = (
      <>
        <h1>Would this be your next bike at {lakh(vals.P)} on-road?</h1>
        <Scale value={a.q5} onPick={(v) => pickAndGo('q5', v)} lo="no chance" hi="definitely" />
      </>
    );
  }

  if (step === 'q6') {
    const opts = {
      range: `${vals.A} km more range`,
      off: `${inr(vals.B)} off`,
      light: `${vals.C} kg lighter`,
      accel: '0-60 half a second quicker',
      clutch: 'Clutch and gears that feel like petrol',
    };
    const order = orderFor('q6', () => [...shuffle(Object.keys(opts)), 'none']);
    const list = order.map((id) => ({ id, label: id === 'none' ? 'None of these' : opts[id] }));
    body = (
      <>
        <h1>Same price. Pick the one upgrade you'd want.</h1>
        <Choice options={list} value={a.q6} onPick={(id) => pickAndGo('q6', id)} />
      </>
    );
  }

  if (step === 'q7') {
    const order = orderFor('q7', () => [...shuffle(Q7_OPTIONS.map((o) => o.id)), 'none']);
    const all = [...Q7_OPTIONS, Q7_LAST];
    const list = order.map((id) => all.find((o) => o.id === id));
    body = (
      <>
        <h1>Same budget. Which one are you riding home?</h1>
        <Choice
          options={list}
          value={a.q7}
          onPick={(id) => {
            if (id === 'petrol') {
              update({ answers: { ...a, q7: id } });
            } else {
              const { q7b, ...rest } = a;
              update({ answers: { ...rest, q7: id } });
              setTimeout(() => advance({}, { q7: id }), 180);
            }
          }}
        />
        {a.q7 === 'petrol' && (
          <div className="followup">
            <h2>Petrol's gone. Now which one?</h2>
            <Choice
              options={Q7B_OPTIONS}
              value={a.q7b}
              onPick={(id) => {
                update({ answers: { ...a, q7: 'petrol', q7b: id } });
                setTimeout(() => advance({}, { q7: 'petrol', q7b: id }), 180);
              }}
            />
          </div>
        )}
      </>
    );
  }

  if (step === 'q8') {
    const order = orderFor('q8', () => shuffle(Q8_OPTIONS));
    body = (
      <>
        <h1>Your bike, your rules. How would you run it?</h1>
        <Choice options={order} value={a.q8} onPick={(id) => pickAndGo('q8', id)} />
      </>
    );
  }

  if (step === 'q9') {
    const steps = settings.q9Steps;
    const q9 = r.q9;
    let start9 = q9.start;
    if (start9 === null) {
      const pool = steps.slice(1, -1);
      start9 = pool[Math.floor(Math.random() * pool.length)];
      queueMicrotask(() => update({ q9: { ...rRef.current.q9, start: start9 } }));
    }
    const nextIdx = (price, ans) => steps.indexOf(price) + (ans === 'Yes' ? 1 : -1);
    let price = start9;
    if (q9.trail.length === 1) {
      const t = q9.trail[0];
      price = steps[nextIdx(t.price, t.answer)];
    }
    const answer = (ans) => {
      const trail = [...q9.trail, { price, answer: ans }];
      const base = { ...rRef.current.q9, start: start9, trail };
      if (trail.length === 1) {
        const ni = nextIdx(price, ans);
        if (ni >= 0 && ni < steps.length) {
          update({ q9: base });
          return;
        }
      }
      update({ q9: base });
      setTimeout(() => advance({ q9: base }), 180);
    };
    body = (
      <>
        <h1>Say it cost more than a plain electric bike. Still in at +{inr(price)}?</h1>
        <div className="choices row">
          <button className="pill" onClick={() => answer('Yes')}>Yes</button>
          <button className="pill" onClick={() => answer('No')}>No</button>
        </div>
      </>
    );
  }

  if (step === 'q10') {
    body = <Q10 key="q10" a={a} setAnswer={setAnswer} onNothing={() => pickAndGo('q10', 'Nothing')}
      onDone={(contact) => {
        finish(contact);
      }} setNext={(fn) => { nextHandler.current = fn; }} hp={hp} />;
  }

  if (step === 'thanks') {
    body = <Thanks r={r} update={update} />;
  }

  // The last answer on q10 for "Nothing" should complete the survey, not advance blindly.
  const qn = /^q(\d+)/.exec(step);
  const isHero = step === 'intro' || step === 'thanks';
  return (
    <Shell
      onBack={showBack ? back : null}
      progress={isHero ? undefined : progress}
      label={qn ? `Question ${qn[1]}` : ''}
      footer={isHero}
      topAlign={step === 'q2'}
    >
      {body}
      <input className="hp" tabIndex={-1} autoComplete="off" aria-hidden="true" name="website"
        onChange={(e) => { hp.current = e.target.value; }} />
    </Shell>
  );
}

function Q10({ a, setAnswer, onNothing, onDone, setNext }) {
  const [c, setC] = useState({ name: '', phone: '', email: '', consent: false });
  const [err, setErr] = useState('');
  const picked = a.q10;
  const wantsContact = picked && picked !== 'Nothing';
  const submit = () => {
    if (!picked) return;
    const phone = c.phone.replace(/\D/g, '').slice(-10);
    const any = c.name.trim() || c.phone.trim() || c.email.trim();
    if (c.phone.trim() && phone.length !== 10) return setErr('Enter a 10-digit phone number.');
    if (c.email.trim() && !/^\S+@\S+\.\S+$/.test(c.email.trim())) return setErr('Enter a valid email.');
    if (any && !c.consent) return setErr('Tick the box to share your details.');
    setErr('');
    onDone(any ? { name: c.name.trim(), phone: c.phone.trim() ? phone : '', email: c.email.trim(), consentAt: new Date().toISOString() } : null);
  };
  setNext(wantsContact ? submit : null);
  return (
    <>
      <h1>If this launched tomorrow, what would you do?</h1>
      <Choice
        options={Q10_OPTIONS}
        value={picked}
        onPick={(id) => {
          if (id === 'Nothing') {
            setAnswer('q10', id);
            setTimeout(() => onDone(null), 180);
          } else setAnswer('q10', id);
        }}
      />
      {wantsContact && (
        <div className="followup">
          <label className="field"><span>Name</span>
            <input value={c.name} onChange={(e) => setC({ ...c, name: e.target.value })} autoComplete="name" /></label>
          <label className="field"><span>Phone</span>
            <input value={c.phone} inputMode="tel" onChange={(e) => setC({ ...c, phone: e.target.value })} autoComplete="tel" /></label>
          <label className="field"><span>Email</span>
            <input value={c.email} type="email" onChange={(e) => setC({ ...c, email: e.target.value })} autoComplete="email" /></label>
          <label className="consent">
            <input type="checkbox" checked={c.consent} onChange={(e) => setC({ ...c, consent: e.target.checked })} />
            <span>{CONSENT_TEXT}</span>
          </label>
          {err && <p className="err">{err}</p>}
          <button className="cta" onClick={submit}>Done</button>
        </div>
      )}
    </>
  );
}

function Thanks({ r, update }) {
  const [text, setText] = useState(r.answers.openText || '');
  const [sent, setSent] = useState(false);
  const send = () => {
    update({ answers: { ...r.answers, openText: text.trim() } });
    setSent(true);
  };
  return (
    <>
      <Logo />
      <div className="grow" />
      <h1>Thank You!</h1>
      {sent ? (
        <p className="muted">Got it. You can close this page.</p>
      ) : (
        <>
          <label className="field">
            <span>Anything that would stop you buying it?</span>
            <textarea rows="4" value={text} onChange={(e) => setText(e.target.value)} />
          </label>
          <button className="cta" onClick={send}>Send</button>
        </>
      )}
    </>
  );
}

function Msg({ title, body }) {
  return (
    <>
      <Logo />
      <div className="grow" />
      <h1>{title}</h1>
      <p className="muted">{body}</p>
    </>
  );
}

const Footer = () => (
  <footer>© 2026 ARYS GARAGE PRIVATE LIMITED. All rights reserved.</footer>
);

function Shell({ children, onBack, progress, label, footer = false, topAlign = false }) {
  return (
    <div className="shell">
      <div className="top">
        {onBack ? (
          <button className="back" onClick={onBack} aria-label="Back"><BackIcon /></button>
        ) : (
          <span className="back-space" />
        )}
        {progress !== undefined && (
          <div className="prog">
            <div className="track">
              <div className="fill" style={{ width: progress + '%' }}><i /></div>
            </div>
            <div className="plabel">{label || '\u00a0'}</div>
          </div>
        )}
      </div>
      <main className={topAlign ? 'top-align' : ''}>{children}</main>
      {footer && <Footer />}
    </div>
  );
}