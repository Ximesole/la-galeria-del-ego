// Recibe las respuestas del test, calcula el Ego y suscribe a la persona en MailerLite.
// La clave va en Vercel (Settings > Environment Variables) como MAILERLITE_API_KEY.
const GRUPOS = { A: '208220819744097702', B: '208220820201277034', C: '208220820615463977' };
const EGO = { A: 'martir', B: 'alarmista', C: 'narciso' };
const API = 'https://connect.mailerlite.com/api';

// Gana la letra mas repetida; en empate decide la pregunta 10; si no, orden A, B, C.
function ganador(r) {
  const n = { A: 0, B: 0, C: 0 };
  r.forEach((x) => { n[x] += 1; });
  const max = Math.max(n.A, n.B, n.C);
  const e = ['A', 'B', 'C'].filter((k) => n[k] === max);
  return e.length > 1 && e.includes(r[9]) ? r[9] : e[0];
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const clave = process.env.MAILERLITE_API_KEY;
  if (req.method === 'GET') return res.status(200).json({ listo: Boolean(clave) });
  if (req.method !== 'POST') return res.status(405).json({ error: 'metodo' });
  if (!clave) return res.status(503).json({ error: 'sin_conexion' });
  let b;
  try { b = typeof req.body === 'string' ? JSON.parse(req.body) : req.body; } catch (e) { b = null; }
  b = b || {};
  if (b.web) return res.status(200).json({ ok: true }); // campo trampa: solo lo llenan los robots
  const email = String(b.email || '').trim().toLowerCase();
  const nombre = String(b.nombre || '').replace(/[^\p{L}\p{M} '’-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 40);
  const r = Array.isArray(b.respuestas) ? b.respuestas : [];
  if (!nombre) return res.status(400).json({ error: 'nombre' });
  if (email.length > 200 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return res.status(400).json({ error: 'email' });
  if (b.acepta !== true || r.length !== 10 || !r.every((x) => ['A', 'B', 'C'].includes(x))) return res.status(400).json({ error: 'datos' });
  const g = ganador(r);
  const pedir = (ruta, op = {}) => fetch(API + ruta, {
    ...op, headers: { Authorization: `Bearer ${clave}`, 'Content-Type': 'application/json', Accept: 'application/json' },
  });
  try {
    // Si ya hizo el test, se saca de los grupos para que el correo vuelva a salir.
    const previo = await pedir('/subscribers/' + encodeURIComponent(email));
    if (previo.ok) {
      const s = (await previo.json()).data;
      const suyos = (s.groups || []).map((x) => String(x.id));
      for (const id of Object.values(GRUPOS)) {
        if (suyos.includes(id)) await pedir(`/subscribers/${s.id}/groups/${id}`, { method: 'DELETE' });
      }
    } else if (previo.status !== 404) throw new Error('consulta ' + previo.status);
    const alta = await pedir('/subscribers', {
      method: 'POST',
      body: JSON.stringify({ email, fields: { name: nombre, ego: EGO[g] }, groups: [GRUPOS[g]], resubscribe: true }),
    });
    if (alta.status === 422) return res.status(400).json({ error: 'email' });
    if (!alta.ok) throw new Error('alta ' + alta.status);
    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error('test:', err.message);
    return res.status(502).json({ error: 'envio' });
  }
};
module.exports.ganador = ganador;
