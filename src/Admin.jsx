import { useMemo, useState } from 'react';
import { CLASS_LABELS, CITIES, Q1_OPTIONS, Q10_OPTIONS, Q8_OPTIONS, PROGRESS } from './config.js';
import {
  getResponses, getContacts, getSettings, saveSettings, archiveResponses, getArchiveCount,
} from './lib/store.js';
import { toCsv, download, ageBand, AGE_BANDS, inr } from './lib/util.js';

const PASS = import.meta.env.VITE_ADMIN_PASS || 'arys';

function Bars({ title, rows, note }) {
  const total = rows.reduce((s, [, n]) => s + n, 0) || 1;
  return (
    <section className="card">
      <h3>{title}</h3>
      {rows.map(([label, n, pct]) => {
        const p = pct !== undefined ? pct : (n / total) * 100;
        return (
          <div className="brow" key={label}>
            <div className="blabel"><span>{label}</span><span>{pct !== undefined ? `${n} · ${Math.round(p)}%` : `${n} · ${Math.round(p)}%`}</span></div>
            <div className="btrack"><div style={{ width: p + '%' }} /></div>
          </div>
        );
      })}
      {note && <p className="muted small">{note}</p>}
    </section>
  );
}

const tally = (list, order) => {
  const m = {};
  list.forEach((v) => { if (v !== undefined && v !== null && v !== '') m[v] = (m[v] || 0) + 1; });
  const keys = order ? [...order, ...Object.keys(m).filter((k) => !order.includes(k))] : Object.keys(m);
  return keys.map((k) => [String(k), m[k] || 0]);
};

export default function Admin() {
  const [ok, setOk] = useState(false);
  const [pw, setPw] = useState('');
  if (!ok) {
    return (
      <div className="shell admin">
        <header><img className="mark small" src="/logo.png" alt="ARYS" width="30" height="40" /></header>
        <main>
          <h1>Admin</h1>
          <label className="field"><span>Passcode</span>
            <input type="password" value={pw} onChange={(e) => setPw(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && setOk(pw === PASS)} /></label>
          <button className="cta" onClick={() => setOk(pw === PASS)}>Enter</button>
        </main>
      </div>
    );
  }
  return <Dashboard />;
}

function Dashboard() {
  const [tick, setTick] = useState(0);
  const refresh = () => setTick((t) => t + 1);
  const all = useMemo(getResponses, [tick]);
  const rows = all.filter((r) => !r.flags.includes('duplicate_phone'));
  const [settings, setSettings] = useState(getSettings());
  const [stepsText, setStepsText] = useState(settings.q9Steps.join(', '));

  const completed = rows.filter((r) => r.status === 'completed');
  const avgMin = completed.length ? completed.reduce((s, r) => s + (r.durationSec || 0), 0) / completed.length / 60 : 0;

  const funnel = ['q1', 'q2', 'q3', 'q4', 'reveal', 'q5', 'q6', 'q7', 'q8', 'q9', 'q10', 'thanks'].map((s) => [
    s === 'thanks' ? 'Completed' : s === 'reveal' ? 'Reveal' : s.toUpperCase(),
    rows.filter((r) => r.reached.includes(s)).length,
  ]);

  const q6 = tally(rows.map((r) => r.answers.q6));
  const q7 = tally(rows.map((r) => r.answers.q7), ['this', 'petrol', 'electric', 'none']);
  const q7b = tally(rows.map((r) => r.answers.q7b), ['this', 'electric', 'neither']);
  const q8 = tally(rows.map((r) => r.answers.q8), Q8_OPTIONS);
  const q10 = tally(rows.map((r) => r.answers.q10), Q10_OPTIONS);
  const byClass = tally(rows.map((r) => r.answers.q1), Q1_OPTIONS.map((o) => o.id));
  const byAge = tally(rows.map((r) => (r.answers.age ? ageBand(r.answers.age) : null)), AGE_BANDS);
  const byCity = tally(rows.map((r) => r.answers.city), CITIES);

  const priceStats = {};
  rows.forEach((r) => r.q9.trail.forEach((t) => {
    const s = (priceStats[t.price] ||= { yes: 0, n: 0 });
    s.n += 1;
    if (t.answer === 'Yes') s.yes += 1;
  }));
  const q9 = Object.keys(priceStats).map(Number).sort((a, b) => a - b)
    .map((p) => [inr(p), priceStats[p].yes, (priceStats[p].yes / priceStats[p].n) * 100]);

  const save = () => {
    const steps = stepsText.split(',').map((x) => Number(x.trim())).filter((x) => !Number.isNaN(x)).sort((a, b) => a - b);
    const next = { ...settings, q9Steps: steps };
    saveSettings(next);
    setSettings(next);
    alert('Saved.');
  };
  const setVal = (cls, k, v) => setSettings({ ...settings, values: { ...settings.values, [cls]: { ...settings.values[cls], [k]: Number(v) } } });

  const exportAnswers = () => {
    const cols = ['id', 'status', 'startedAt', 'completedAt', 'durationSec', 'src', 'device', 'geared', 'q1', 'class', 'age', 'city',
      'q3', 'q4', 'q5', 'q6', 'q7', 'q7b', 'q8', 'q9Start', 'q9Trail', 'q10', 'openText', 'flags', 'orderQ4', 'orderQ6', 'orderQ7', 'orderQ8', 'timingsSec'];
    const data = all.map((r) => ({
      id: r.id, status: r.status,
      startedAt: new Date(r.startedAt).toISOString(),
      completedAt: r.completedAt ? new Date(r.completedAt).toISOString() : '',
      durationSec: r.durationSec ?? '', src: r.src, device: r.device, geared: r.geared ?? '',
      q1: r.answers.q1, class: r.cls, age: r.answers.age, city: r.answers.city,
      q3: r.answers.q3, q4: r.answers.q4, q5: r.answers.q5, q6: r.answers.q6, q7: r.answers.q7, q7b: r.answers.q7b,
      q8: r.answers.q8, q9Start: r.q9.start ?? '',
      q9Trail: r.q9.trail.map((t) => `${t.price}:${t.answer}`).join('|'),
      q10: r.answers.q10, openText: r.answers.openText, flags: r.flags.join('|'),
      orderQ4: (r.orders.q4 || []).join('|'), orderQ6: (r.orders.q6 || []).join('|'),
      orderQ7: (r.orders.q7 || []).join('|'), orderQ8: (r.orders.q8 || []).join('|'),
      timingsSec: Object.entries(r.timings).map(([k, v]) => `${k}:${Math.round(v / 1000)}`).join('|'),
    }));
    download('arys-v3-answers.csv', toCsv(cols, data));
  };
  const exportContacts = () => {
    const cols = ['responseId', 'name', 'phone', 'email', 'consentAt'];
    download('arys-v3-contacts.csv', toCsv(cols, getContacts()));
  };
  const archive = () => {
    if (!window.confirm('Move all current responses to the archive? Nothing is deleted.')) return;
    archiveResponses();
    refresh();
  };

  return (
    <div className="shell admin">
      <header><img className="mark small" src="/logo.png" alt="ARYS" width="30" height="40" /></header>
      <main>
        <h1>Survey V3</h1>
        <div className="stats">
          <div><b>{rows.length}</b><span>started</span></div>
          <div><b>{completed.length}</b><span>completed</span></div>
          <div><b>{avgMin.toFixed(1)}m</b><span>avg time</span></div>
          <div><b>{rows.filter((r) => r.flags.includes('fast_under_60s')).length}</b><span>under 60s</span></div>
        </div>

        <div className="actions">
          <button className="pill" onClick={exportAnswers}>Export answers CSV</button>
          <button className="pill" onClick={exportContacts}>Export contacts CSV</button>
          <button className="pill" onClick={refresh}>Refresh</button>
          <button className="pill" onClick={archive}>Archive responses ({getArchiveCount()} archived)</button>
        </div>

        <Bars title="Funnel" rows={funnel} note="Screens reached." />
        <Bars title="Q6 upgrade choice" rows={q6} />
        <Bars title="Q7 riding home" rows={q7} />
        <Bars title="Q7b petrol removed" rows={q7b} />
        <Bars title="Q8 how they'd run it" rows={q8} />
        <Bars title="Q9 Yes rate by price" rows={q9} />
        <Bars title="Q10 launch day" rows={q10} />
        <Bars title="Count by Q1 class" rows={byClass} />
        <Bars title="Count by age band" rows={byAge} />
        <Bars title="Count by city" rows={byCity} />

        <section className="card">
          <h3>Settings</h3>
          <label className="field"><span>Quota (completes)</span>
            <input type="number" value={settings.quota} onChange={(e) => setSettings({ ...settings, quota: Number(e.target.value) })} /></label>
          <p className="muted small">{completed.length} of {settings.quota} completed</p>
          <label className="consent"><input type="checkbox" checked={settings.paused}
            onChange={(e) => setSettings({ ...settings, paused: e.target.checked })} /><span>Pause survey</span></label>
          <label className="field"><span>Q9 price steps (comma separated, lowest first)</span>
            <input value={stepsText} onChange={(e) => setStepsText(e.target.value)} /></label>
          <h4>Values by Q1 class (P in rupees, A km, B rupees, C kg)</h4>
          {Object.keys(CLASS_LABELS).map((cls) => (
            <div className="vrow" key={cls}>
              <span>{CLASS_LABELS[cls]}</span>
              {['P', 'A', 'B', 'C'].map((k) => (
                <input key={k} type="number" aria-label={k} placeholder={k} value={settings.values[cls][k]} onChange={(e) => setVal(cls, k, e.target.value)} />
              ))}
            </div>
          ))}
          <button className="cta" onClick={save}>Save settings</button>
        </section>
      </main>
    </div>
  );
}
