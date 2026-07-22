'use client';

import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Calendar, Plus, Search, Trash2, Edit2, X, CheckCircle2,
  AlertCircle, Loader2, RefreshCw, Phone, Mail, Clock,
  User, FileText, Link, ChevronDown, Filter, CalendarDays,
  Check, XCircle, RotateCcw
} from 'lucide-react';
import { api, Booking, BookingStats } from '@/lib/api';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';

// ─── Constants ────────────────────────────────────────────────────────────────

const SERVICE_TYPES = ['Product Demo', 'Support Call', 'Onboarding Session', 'Sales Call', 'Consultation'];
const TIME_SLOTS = [
  '09:00','09:30','10:00','10:30','11:00','11:30',
  '13:00','13:30','14:00','14:30','15:00','15:30','16:00','16:30','17:00'
];
const STATUS_CONFIG: Record<string, { label: string; color: string; bg: string; border: string; icon: React.ComponentType<any> }> = {
  confirmed:   { label: 'Confirmed',   color: 'text-emerald-400', bg: 'bg-emerald-500/10', border: 'border-emerald-500/25', icon: CheckCircle2 },
  cancelled:   { label: 'Cancelled',   color: 'text-red-400',     bg: 'bg-red-500/10',     border: 'border-red-500/25',     icon: XCircle },
  completed:   { label: 'Completed',   color: 'text-sky-400',     bg: 'bg-sky-500/10',     border: 'border-sky-500/25',     icon: Check },
  rescheduled: { label: 'Rescheduled', color: 'text-amber-400',   bg: 'bg-amber-500/10',   border: 'border-amber-500/25',   icon: RotateCcw },
};
const SERVICE_COLORS: Record<string, string> = {
  'Product Demo': 'text-violet-400',
  'Support Call': 'text-red-400',
  'Onboarding Session': 'text-emerald-400',
  'Sales Call': 'text-sky-400',
  'Consultation': 'text-amber-400',
};

// ─── Stat Widget ──────────────────────────────────────────────────────────────
function StatWidget({ label, value, sub, color }: { label: string; value: number; sub?: string; color: string }) {
  return (
    <div className="bg-zinc-950/40 border border-white/5 rounded-2xl p-4 space-y-1">
      <p className="text-[10px] text-zinc-500 font-mono uppercase tracking-wider">{label}</p>
      <p className={`text-2xl font-bold ${color}`}>{value}</p>
      {sub && <p className="text-[10px] text-zinc-500">{sub}</p>}
    </div>
  );
}

// ─── Booking Form Modal ───────────────────────────────────────────────────────
function BookingModal({
  booking, availableSlots, onClose, onSave
}: {
  booking: Partial<Booking> | null;
  availableSlots: string[];
  onClose: () => void;
  onSave: (data: Partial<Booking>) => Promise<void>;
}) {
  const isEdit = !!booking?.id;
  const [form, setForm] = useState<Partial<Booking>>({
    customer_name: '', phone: '', email: '', date: new Date().toISOString().split('T')[0],
    time: '10:00', service_type: 'Product Demo', duration_minutes: 30, notes: '', status: 'confirmed',
    ...booking,
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = (k: keyof Booking, v: any) => setForm(prev => ({ ...prev, [k]: v }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await onSave(form);
      onClose();
    } catch (err: any) {
      setError(err.message || 'Failed to save booking.');
    } finally { setSaving(false); }
  };

  return (
    <>
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 0.6 }} exit={{ opacity: 0 }}
        onClick={onClose} className="fixed inset-0 bg-black z-40" />
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 20 }}
        transition={{ type: 'spring', bounce: 0.15, duration: 0.4 }}
        className="fixed inset-0 z-50 flex items-center justify-center p-4"
      >
        <div className="w-full max-w-lg bg-zinc-950 border border-white/10 rounded-2xl shadow-2xl overflow-hidden">
          <div className="flex items-center justify-between p-5 border-b border-white/5">
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Calendar className="w-4 h-4 text-primary" />
                {isEdit ? 'Edit Booking' : 'New Booking'}
              </h3>
              <p className="text-[11px] text-zinc-400 mt-0.5">
                {isEdit ? `Editing: ${booking?.confirmation_id}` : 'Create a new appointment manually.'}
              </p>
            </div>
            <button onClick={onClose}
              className="w-8 h-8 rounded-lg bg-zinc-900 border border-white/5 flex items-center justify-center text-zinc-400 hover:text-white transition-colors">
              <X className="w-4 h-4" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2 space-y-1.5">
                <label className="text-[10px] text-zinc-400 font-mono uppercase tracking-wider">Customer Name *</label>
                <div className="relative">
                  <User className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-zinc-500" />
                  <input value={form.customer_name || ''} onChange={e => set('customer_name', e.target.value)}
                    placeholder="John Smith" required
                    className="w-full bg-zinc-900/60 border border-white/8 rounded-xl pl-9 pr-3.5 py-2.5 text-xs text-zinc-200 placeholder-zinc-600 outline-none focus:border-primary/50 transition-all" />
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="text-[10px] text-zinc-400 font-mono uppercase tracking-wider">Phone</label>
                <div className="relative">
                  <Phone className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-zinc-500" />
                  <input value={form.phone || ''} onChange={e => set('phone', e.target.value)}
                    placeholder="+1 555 0100"
                    className="w-full bg-zinc-900/60 border border-white/8 rounded-xl pl-9 pr-3.5 py-2.5 text-xs text-zinc-200 placeholder-zinc-600 outline-none focus:border-primary/50 transition-all" />
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="text-[10px] text-zinc-400 font-mono uppercase tracking-wider">Email</label>
                <div className="relative">
                  <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-zinc-500" />
                  <input value={form.email || ''} onChange={e => set('email', e.target.value)}
                    type="email" placeholder="john@company.com"
                    className="w-full bg-zinc-900/60 border border-white/8 rounded-xl pl-9 pr-3.5 py-2.5 text-xs text-zinc-200 placeholder-zinc-600 outline-none focus:border-primary/50 transition-all" />
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="text-[10px] text-zinc-400 font-mono uppercase tracking-wider">Date *</label>
                <input type="date" value={form.date || ''} onChange={e => set('date', e.target.value)} required
                  className="w-full bg-zinc-900/60 border border-white/8 rounded-xl px-3.5 py-2.5 text-xs text-zinc-200 outline-none focus:border-primary/50 transition-all" />
              </div>
              <div className="space-y-1.5">
                <label className="text-[10px] text-zinc-400 font-mono uppercase tracking-wider">Time *</label>
                <select value={form.time || '10:00'} onChange={e => set('time', e.target.value)} required
                  className="w-full bg-zinc-900/60 border border-white/8 rounded-xl px-3.5 py-2.5 text-xs text-zinc-200 outline-none focus:border-primary/50 transition-all">
                  {TIME_SLOTS.map(t => (
                    <option key={t} value={t} disabled={!availableSlots.includes(t) && form.time !== t}>
                      {t}{!availableSlots.includes(t) && form.time !== t ? ' (Taken)' : ''}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="text-[10px] text-zinc-400 font-mono uppercase tracking-wider">Service Type *</label>
                <select value={form.service_type || 'Product Demo'} onChange={e => set('service_type', e.target.value)} required
                  className="w-full bg-zinc-900/60 border border-white/8 rounded-xl px-3.5 py-2.5 text-xs text-zinc-200 outline-none focus:border-primary/50 transition-all">
                  {SERVICE_TYPES.map(s => <option key={s}>{s}</option>)}
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="text-[10px] text-zinc-400 font-mono uppercase tracking-wider">Duration (mins)</label>
                <select value={form.duration_minutes || 30} onChange={e => set('duration_minutes', parseInt(e.target.value))}
                  className="w-full bg-zinc-900/60 border border-white/8 rounded-xl px-3.5 py-2.5 text-xs text-zinc-200 outline-none focus:border-primary/50 transition-all">
                  {[15,30,45,60,90,120].map(d => <option key={d} value={d}>{d} minutes</option>)}
                </select>
              </div>
              {isEdit && (
                <div className="col-span-2 space-y-1.5">
                  <label className="text-[10px] text-zinc-400 font-mono uppercase tracking-wider">Status</label>
                  <select value={form.status || 'confirmed'} onChange={e => set('status', e.target.value)}
                    className="w-full bg-zinc-900/60 border border-white/8 rounded-xl px-3.5 py-2.5 text-xs text-zinc-200 outline-none focus:border-primary/50 transition-all">
                    {Object.keys(STATUS_CONFIG).map(s => <option key={s} value={s}>{STATUS_CONFIG[s].label}</option>)}
                  </select>
                </div>
              )}
              <div className="col-span-2 space-y-1.5">
                <label className="text-[10px] text-zinc-400 font-mono uppercase tracking-wider">Notes</label>
                <textarea value={form.notes || ''} onChange={e => set('notes', e.target.value)}
                  rows={3} placeholder="Agenda, special requirements..."
                  className="w-full bg-zinc-900/60 border border-white/8 rounded-xl px-3.5 py-2.5 text-xs text-zinc-200 placeholder-zinc-600 resize-none outline-none focus:border-primary/50 transition-all" />
              </div>
            </div>

            {error && (
              <div className="p-3 rounded-xl border border-red-500/25 bg-red-500/8 flex items-center gap-2 text-xs text-red-400">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />{error}
              </div>
            )}

            <div className="flex gap-3 pt-1">
              <button type="button" onClick={onClose}
                className="flex-1 py-2.5 rounded-xl border border-white/10 text-xs text-zinc-300 hover:bg-zinc-900 transition-all">
                Cancel
              </button>
              <button type="submit" disabled={saving}
                className="flex-1 py-2.5 rounded-xl grad-primary text-white text-xs font-semibold flex items-center justify-center gap-2 hover:opacity-90 disabled:opacity-40 transition-all">
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                {saving ? 'Saving...' : isEdit ? 'Update Booking' : 'Create Booking'}
              </button>
            </div>
          </form>
        </div>
      </motion.div>
    </>
  );
}

// ─── Booking Row ──────────────────────────────────────────────────────────────
function BookingRow({ booking, onEdit, onCancel, onDelete }: {
  booking: Booking;
  onEdit: () => void;
  onCancel: () => void;
  onDelete: () => void;
}) {
  const sc = STATUS_CONFIG[booking.status] || STATUS_CONFIG.confirmed;
  const StatusIcon = sc.icon;
  const svcColor = SERVICE_COLORS[booking.service_type] || 'text-zinc-400';

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, height: 0 }}
      className="grid grid-cols-12 gap-3 items-center px-4 py-3.5 rounded-xl border border-white/5 bg-zinc-950/30 hover:bg-zinc-950/50 hover:border-white/8 transition-all"
    >
      {/* Status dot */}
      <div className="col-span-1 flex justify-center">
        <div className={`flex items-center gap-1 px-2 py-1 rounded-lg border text-[9px] font-mono ${sc.bg} ${sc.border} ${sc.color}`}>
          <StatusIcon className="w-2.5 h-2.5" />
        </div>
      </div>

      {/* Customer */}
      <div className="col-span-3">
        <p className="text-xs font-semibold text-white truncate">{booking.customer_name}</p>
        <div className="flex items-center gap-2 mt-0.5">
          {booking.email && <span className="text-[9px] text-zinc-500 font-mono truncate">{booking.email}</span>}
        </div>
      </div>

      {/* Date/Time */}
      <div className="col-span-2">
        <p className="text-xs font-mono text-zinc-200">{booking.date}</p>
        <p className="text-[10px] font-mono text-zinc-500">{booking.time} · {booking.duration_minutes}m</p>
      </div>

      {/* Service */}
      <div className="col-span-2">
        <span className={`text-[10px] font-semibold font-mono ${svcColor}`}>{booking.service_type}</span>
      </div>

      {/* Confirmation */}
      <div className="col-span-2">
        {booking.confirmation_id ? (
          <span className="text-[9px] font-mono text-zinc-500 bg-zinc-900 border border-white/5 px-1.5 py-0.5 rounded-md">
            {booking.confirmation_id}
          </span>
        ) : <span className="text-[9px] text-zinc-700">—</span>}
        {booking.meeting_link && (
          <a href={booking.meeting_link} target="_blank" rel="noreferrer"
            className="flex items-center gap-1 text-[9px] font-mono text-primary/70 hover:text-primary mt-0.5 truncate transition-colors" onClick={e => e.stopPropagation()}>
            <Link className="w-2.5 h-2.5" /> Join Link
          </a>
        )}
      </div>

      {/* Actions */}
      <div className="col-span-2 flex items-center justify-end gap-1.5">
        <button onClick={onEdit}
          className="w-7 h-7 rounded-lg bg-zinc-900 border border-white/5 flex items-center justify-center text-zinc-400 hover:text-white hover:border-white/15 transition-all">
          <Edit2 className="w-3 h-3" />
        </button>
        {booking.status !== 'cancelled' && (
          <button onClick={onCancel}
            className="w-7 h-7 rounded-lg bg-zinc-900 border border-white/5 flex items-center justify-center text-zinc-400 hover:text-amber-400 hover:border-amber-500/20 transition-all">
            <XCircle className="w-3 h-3" />
          </button>
        )}
        <button onClick={onDelete}
          className="w-7 h-7 rounded-lg bg-zinc-900 border border-white/5 flex items-center justify-center text-zinc-400 hover:text-red-400 hover:border-red-500/20 transition-all">
          <Trash2 className="w-3 h-3" />
        </button>
      </div>
    </motion.div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────
export default function BookingsPage() {
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [stats, setStats] = useState<BookingStats>({ total: 0, confirmed: 0, cancelled: 0, today: 0 });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Filter state
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [dateFilter, setDateFilter] = useState('');

  // Modal state
  const [showModal, setShowModal] = useState(false);
  const [editingBooking, setEditingBooking] = useState<Partial<Booking> | null>(null);
  const [availableSlots, setAvailableSlots] = useState<string[]>(TIME_SLOTS);

  useEffect(() => {
    init();
    const interval = setInterval(() => load(false), 15000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    load(false);
  }, [statusFilter, dateFilter, search]);

  const init = async () => {
    setLoading(true);
    await Promise.all([load(false), loadStats()]);
    setLoading(false);
  };

  const load = async (showRefresh = true) => {
    if (showRefresh) setRefreshing(true);
    try {
      const data = await api.getBookings({
        status: statusFilter !== 'all' ? statusFilter : undefined,
        date: dateFilter || undefined,
        search: search || undefined,
      });
      setBookings(Array.isArray(data) ? data : []);
    } catch (e) { console.error(e); }
    finally { if (showRefresh) setRefreshing(false); }
  };

  const loadStats = async () => {
    try {
      const s = await api.getBookingStats();
      setStats(s);
    } catch (e) { console.error(e); }
  };

  const openCreate = async () => {
    const today = new Date().toISOString().split('T')[0];
    try {
      const av = await api.getAvailability(today);
      setAvailableSlots(av.available);
    } catch { setAvailableSlots(TIME_SLOTS); }
    setEditingBooking(null);
    setShowModal(true);
  };

  const openEdit = async (b: Booking) => {
    try {
      const av = await api.getAvailability(b.date);
      setAvailableSlots([...av.available, b.time]);
    } catch { setAvailableSlots(TIME_SLOTS); }
    setEditingBooking(b);
    setShowModal(true);
  };

  const handleSave = async (data: Partial<Booking>) => {
    if (editingBooking?.id) {
      await api.updateBooking(editingBooking.id, data);
    } else {
      await api.createBooking(data);
    }
    await Promise.all([load(false), loadStats()]);
  };

  const handleCancel = async (id: string) => {
    if (!confirm('Cancel this booking?')) return;
    await api.updateBooking(id, { status: 'cancelled' });
    await Promise.all([load(false), loadStats()]);
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Permanently delete this booking?')) return;
    await api.deleteBooking(id);
    await Promise.all([load(false), loadStats()]);
  };

  return (
    <div className="space-y-6">

      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2">
            <CalendarDays className="w-6 h-6 text-primary" />
            Booking Management
          </h1>
          <p className="text-zinc-400 text-xs mt-1">
            Manage customer appointments. Integrated with AI Tool Calling — bookings from Gemini appear here automatically.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button onClick={() => { load(true); loadStats(); }} disabled={refreshing}
            className="flex items-center gap-1.5 text-xs px-3.5 py-2.5 rounded-xl border border-white/10 bg-zinc-900 text-zinc-300 hover:bg-zinc-800 transition-all">
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button onClick={openCreate}
            className="flex items-center gap-1.5 text-xs font-semibold px-4 py-2.5 rounded-xl grad-primary text-white hover:opacity-90 shadow-md shadow-primary/20 transition-all">
            <Plus className="w-4 h-4" />
            New Booking
          </button>
        </div>
      </div>

      {/* Stats Row */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatWidget label="Total Bookings"  value={stats.total}     color="text-white"        sub="all time" />
        <StatWidget label="Confirmed"       value={stats.confirmed} color="text-emerald-400"  sub="active" />
        <StatWidget label="Cancelled"       value={stats.cancelled} color="text-red-400"      sub="this period" />
        <StatWidget label="Today"           value={stats.today}     color="text-primary"      sub="appointments" />
      </div>

      {/* Filters */}
      <Card className="bg-zinc-950/20 border-white/5">
        <CardContent className="py-4">
          <div className="flex flex-col md:flex-row gap-3">
            {/* Search */}
            <div className="flex-1 relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500" />
              <input value={search} onChange={e => setSearch(e.target.value)}
                placeholder="Search by customer name, email, phone..."
                className="w-full bg-zinc-900/60 border border-white/8 rounded-xl pl-10 pr-3.5 py-2.5 text-xs text-zinc-200 placeholder-zinc-600 outline-none focus:border-primary/50 transition-all" />
            </div>
            {/* Date filter */}
            <input type="date" value={dateFilter} onChange={e => setDateFilter(e.target.value)}
              className="bg-zinc-900/60 border border-white/8 rounded-xl px-3.5 py-2.5 text-xs text-zinc-200 outline-none focus:border-primary/50 transition-all" />
            {/* Status filter */}
            <div className="flex gap-1.5 flex-wrap">
              {['all', 'confirmed', 'completed', 'rescheduled', 'cancelled'].map(s => (
                <button key={s} onClick={() => setStatusFilter(s)}
                  className={`px-3 py-2 rounded-xl text-[10px] font-mono border transition-all ${
                    statusFilter === s
                      ? s === 'all'
                        ? 'bg-primary/15 border-primary/40 text-primary'
                        : `${STATUS_CONFIG[s]?.bg || 'bg-zinc-900'} ${STATUS_CONFIG[s]?.border || 'border-white/10'} ${STATUS_CONFIG[s]?.color || 'text-zinc-300'}`
                      : 'bg-zinc-900/40 border-white/5 text-zinc-400 hover:border-white/10'
                  }`}>
                  {s === 'all' ? 'All' : STATUS_CONFIG[s]?.label || s}
                </button>
              ))}
              {(dateFilter || search) && (
                <button onClick={() => { setDateFilter(''); setSearch(''); }}
                  className="px-3 py-2 rounded-xl text-[10px] font-mono border border-white/5 text-zinc-500 hover:text-zinc-300 bg-zinc-900/40 transition-all flex items-center gap-1">
                  <X className="w-3 h-3" /> Clear
                </button>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Bookings Table */}
      <Card className="bg-zinc-950/20 border-white/5">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-semibold text-white flex items-center gap-2">
            <Calendar className="w-4 h-4 text-zinc-400" />
            Appointments
            <span className="text-[10px] font-mono text-zinc-500 bg-zinc-900 border border-white/5 px-2 py-0.5 rounded-md">
              {bookings.length} records
            </span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="py-16 flex flex-col items-center gap-3">
              <Loader2 className="w-7 h-7 text-primary animate-spin" />
              <p className="text-xs text-zinc-400 font-mono">Loading bookings...</p>
            </div>
          ) : bookings.length === 0 ? (
            <div className="py-16 text-center space-y-3">
              <CalendarDays className="w-10 h-10 text-zinc-700 mx-auto" />
              <p className="text-xs text-zinc-500 font-mono">No bookings found.</p>
              <p className="text-[11px] text-zinc-600">Create one manually or run a booking request via the Tool Calling system.</p>
              <button onClick={openCreate}
                className="mt-2 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl grad-primary text-white text-xs font-semibold hover:opacity-90 transition-all">
                <Plus className="w-4 h-4" /> Create First Booking
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              {/* Table Header */}
              <div className="grid grid-cols-12 gap-3 px-4 py-2 text-[9px] font-mono text-zinc-500 uppercase tracking-wider border-b border-white/5">
                <div className="col-span-1">Status</div>
                <div className="col-span-3">Customer</div>
                <div className="col-span-2">Date / Time</div>
                <div className="col-span-2">Service</div>
                <div className="col-span-2">Confirmation</div>
                <div className="col-span-2 text-right">Actions</div>
              </div>

              <AnimatePresence mode="popLayout">
                {bookings.map(b => (
                  <BookingRow
                    key={b.id}
                    booking={b}
                    onEdit={() => openEdit(b)}
                    onCancel={() => handleCancel(b.id)}
                    onDelete={() => handleDelete(b.id)}
                  />
                ))}
              </AnimatePresence>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Modal */}
      <AnimatePresence>
        {showModal && (
          <BookingModal
            booking={editingBooking}
            availableSlots={availableSlots}
            onClose={() => setShowModal(false)}
            onSave={handleSave}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
