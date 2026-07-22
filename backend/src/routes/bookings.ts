import { Router, Request, Response } from 'express';
import { db } from '../config/db';

const router = Router();

const SERVICE_TYPES = ['Product Demo', 'Support Call', 'Onboarding Session', 'Sales Call', 'Consultation'];

// GET /api/bookings — list all bookings (with optional filters)
router.get('/', async (req: Request, res: Response) => {
  const { status, date, search } = req.query;
  let query = 'SELECT * FROM bookings WHERE 1=1';
  const params: any[] = [];
  let idx = 1;

  if (status && status !== 'all') {
    query += ` AND status = $${idx++}`;
    params.push(status);
  }
  if (date) {
    query += ` AND date = $${idx++}`;
    params.push(date);
  }
  if (search) {
    query += ` AND (customer_name ILIKE $${idx} OR email ILIKE $${idx} OR phone ILIKE $${idx})`;
    params.push(`%${search}%`);
    idx++;
  }

  query += ' ORDER BY date DESC, time DESC';

  try {
    const result = await db.query(query, params);
    res.json(result.rows);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/bookings/stats — summary counts for dashboard widgets
router.get('/stats', async (_req: Request, res: Response) => {
  try {
    const totalRes   = await db.query("SELECT COUNT(*) as count FROM bookings");
    const confirmedRes = await db.query("SELECT COUNT(*) as count FROM bookings WHERE status = 'confirmed'");
    const cancelledRes = await db.query("SELECT COUNT(*) as count FROM bookings WHERE status = 'cancelled'");
    const todayRes   = await db.query("SELECT COUNT(*) as count FROM bookings WHERE date = $1 AND status != 'cancelled'", [new Date().toISOString().split('T')[0]]);

    res.json({
      total:     parseInt(totalRes.rows[0]?.count || '0', 10),
      confirmed: parseInt(confirmedRes.rows[0]?.count || '0', 10),
      cancelled: parseInt(cancelledRes.rows[0]?.count || '0', 10),
      today:     parseInt(todayRes.rows[0]?.count || '0', 10),
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/bookings/availability?date=YYYY-MM-DD — return free slots for a date
router.get('/availability', async (req: Request, res: Response) => {
  const { date } = req.query;
  if (!date) return res.status(400).json({ error: 'date query param is required.' });
  try {
    const booked = await db.query(
      "SELECT time FROM bookings WHERE date = $1 AND status != 'cancelled'",
      [date]
    );
    const takenTimes = booked.rows.map((r: any) => r.time);
    const allSlots = [
      '09:00','09:30','10:00','10:30','11:00','11:30',
      '13:00','13:30','14:00','14:30','15:00','15:30','16:00','16:30','17:00'
    ];
    const available = allSlots.filter(s => !takenTimes.includes(s));
    res.json({ date, available, booked: takenTimes });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/bookings/:id — single booking
router.get('/:id', async (req: Request, res: Response) => {
  try {
    const result = await db.query('SELECT * FROM bookings WHERE id = $1', [req.params.id]);
    if (result.rows.length === 0) return res.status(404).json({ error: 'Booking not found.' });
    res.json(result.rows[0]);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/bookings — create a new booking manually
router.post('/', async (req: Request, res: Response) => {
  const { customer_name, phone, email, date, time, service_type, duration_minutes, notes } = req.body;
  if (!customer_name || !date || !time || !service_type) {
    return res.status(400).json({ error: 'customer_name, date, time, and service_type are required.' });
  }
  if (!SERVICE_TYPES.includes(service_type)) {
    return res.status(400).json({ error: `service_type must be one of: ${SERVICE_TYPES.join(', ')}` });
  }

  // Conflict check
  const conflict = await db.query(
    "SELECT id FROM bookings WHERE date = $1 AND time = $2 AND status != 'cancelled'",
    [date, time]
  );
  if (conflict.rows.length > 0) {
    return res.status(409).json({ error: `Slot ${date} at ${time} is already booked.` });
  }

  const id = `bk_${Math.random().toString(36).substr(2, 9)}`;
  const confirmId = `BK-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
  const meetingLink = `https://meet.saasify.io/${confirmId.toLowerCase()}`;

  try {
    await db.query(
      `INSERT INTO bookings (id, customer_name, phone, email, date, time, service_type, duration_minutes, notes, status, confirmation_id, meeting_link)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [id, customer_name, phone || '', email || '', date, time, service_type, duration_minutes || 30, notes || '', 'confirmed', confirmId, meetingLink]
    );
    const result = await db.query('SELECT * FROM bookings WHERE id = $1', [id]);
    res.status(201).json(result.rows[0]);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// PATCH /api/bookings/:id — update booking fields
router.patch('/:id', async (req: Request, res: Response) => {
  const { customer_name, phone, email, date, time, service_type, duration_minutes, notes, status } = req.body;

  const check = await db.query('SELECT * FROM bookings WHERE id = $1', [req.params.id]);
  if (check.rows.length === 0) return res.status(404).json({ error: 'Booking not found.' });

  // If changing date/time, check conflict (excluding this booking)
  if ((date || time) && status !== 'cancelled') {
    const newDate = date || check.rows[0].date;
    const newTime = time || check.rows[0].time;
    const conflict = await db.query(
      "SELECT id FROM bookings WHERE date = $1 AND time = $2 AND status != 'cancelled' AND id != $3",
      [newDate, newTime, req.params.id]
    );
    if (conflict.rows.length > 0) {
      return res.status(409).json({ error: `Slot ${newDate} at ${newTime} is already taken.` });
    }
  }

  try {
    await db.query(
      `UPDATE bookings SET
        customer_name   = COALESCE($1, customer_name),
        phone           = COALESCE($2, phone),
        email           = COALESCE($3, email),
        date            = COALESCE($4, date),
        time            = COALESCE($5, time),
        service_type    = COALESCE($6, service_type),
        duration_minutes= COALESCE($7, duration_minutes),
        notes           = COALESCE($8, notes),
        status          = COALESCE($9, status),
        updated_at      = CURRENT_TIMESTAMP
       WHERE id = $10`,
      [customer_name, phone, email, date, time, service_type, duration_minutes, notes, status, req.params.id]
    );
    const result = await db.query('SELECT * FROM bookings WHERE id = $1', [req.params.id]);
    res.json(result.rows[0]);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/bookings/:id — hard delete (for admin use; prefer PATCH to cancel)
router.delete('/:id', async (req: Request, res: Response) => {
  try {
    const check = await db.query('SELECT id FROM bookings WHERE id = $1', [req.params.id]);
    if (check.rows.length === 0) return res.status(404).json({ error: 'Booking not found.' });
    await db.query('DELETE FROM bookings WHERE id = $1', [req.params.id]);
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
