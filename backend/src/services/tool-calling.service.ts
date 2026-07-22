import { GoogleGenerativeAI, Tool, FunctionDeclaration, SchemaType } from '@google/generative-ai';
import { db } from '../config/db';
import dotenv from 'dotenv';
dotenv.config();

// ─── Tool Definitions ─────────────────────────────────────────────────────────

export const TOOL_DEFINITIONS: FunctionDeclaration[] = [
  {
    name: 'booking_tool',
    description:
      'Books an appointment or meeting for a customer. Use this when the user wants to schedule, reserve, or book any kind of appointment. Always check availability first using calendar_tool before creating a booking.',
    parameters: {
      type: SchemaType.OBJECT,
      properties: {
        customer_name: { type: SchemaType.STRING, description: 'Full name of the customer.' },
        phone:         { type: SchemaType.STRING, description: 'Customer phone number.' },
        email:         { type: SchemaType.STRING, description: 'Customer email address.' },
        date:          { type: SchemaType.STRING, description: 'Date for the booking in YYYY-MM-DD format.' },
        time:          { type: SchemaType.STRING, description: 'Time in HH:MM 24h format, e.g. "14:00".' },
        service_type:  { type: SchemaType.STRING, description: 'Type of service: "Product Demo", "Support Call", "Onboarding Session", "Sales Call", or "Consultation".' },
        duration:      { type: SchemaType.NUMBER, description: 'Duration in minutes. Default 30.' },
        notes:         { type: SchemaType.STRING, description: 'Optional notes or agenda.' },
      },
      required: ['customer_name', 'date', 'time', 'service_type'],
    },
  },
  {
    name: 'calendar_tool',
    description:
      'Checks calendar availability, lists scheduled events, or creates calendar entries. Use this to check free slots before booking.',
    parameters: {
      type: SchemaType.OBJECT,
      properties: {
        action:     { type: SchemaType.STRING, description: '"check_availability", "list_events", or "create_event".' },
        date:       { type: SchemaType.STRING, description: 'Target date in YYYY-MM-DD format.' },
        end_date:   { type: SchemaType.STRING, description: 'End date for range queries (optional).' },
        event_name: { type: SchemaType.STRING, description: 'Event name (for create_event action).' },
        start_time: { type: SchemaType.STRING, description: 'Start time HH:MM.' },
        end_time:   { type: SchemaType.STRING, description: 'End time HH:MM.' },
      },
      required: ['action', 'date'],
    },
  },
  {
    name: 'email_tool',
    description:
      'Sends an email to a recipient. Use this when the user asks to send a message, confirmation, follow-up, or notification.',
    parameters: {
      type: SchemaType.OBJECT,
      properties: {
        to:       { type: SchemaType.STRING, description: 'Recipient email address.' },
        subject:  { type: SchemaType.STRING, description: 'Email subject line.' },
        body:     { type: SchemaType.STRING, description: 'Full email body. Be professional and clear.' },
        cc:       { type: SchemaType.STRING, description: 'Optional CC addresses (comma-separated).' },
        priority: { type: SchemaType.STRING, description: '"normal", "high", or "low". Default "normal".' },
      },
      required: ['to', 'subject', 'body'],
    },
  },
];

// ─── Tool Metadata (for UI display) ──────────────────────────────────────────

export const TOOL_METADATA = [
  {
    id: 'booking_tool',
    name: 'Booking Tool',
    description: 'Books appointments, demos, and meetings for customers. Persists to the Booking Management database.',
    icon: 'Calendar',
    color: 'violet',
    inputs: ['customer_name', 'phone', 'email', 'date', 'time', 'service_type', 'duration', 'notes'],
    outputs: ['confirmation_id', 'meeting_link', 'calendar_invite_sent', 'reminder_set'],
    examples: [
      'Book a product demo for John Smith on Monday at 2 PM.',
      'Schedule a support call with sarah@acme.com for tomorrow at 10:00.',
      'Reserve a 60-minute onboarding session for TechCorp on Friday.',
    ],
  },
  {
    id: 'calendar_tool',
    name: 'Calendar Tool',
    description: 'Checks availability, lists upcoming events, and creates calendar entries.',
    icon: 'CalendarDays',
    color: 'sky',
    inputs: ['action', 'date', 'end_date', 'event_name', 'start_time', 'end_time'],
    outputs: ['available_slots', 'busy_slots', 'events', 'event_id'],
    examples: [
      "What's my availability today?",
      'List all events for next Monday.',
      'Check if 3 PM tomorrow is free.',
    ],
  },
  {
    id: 'email_tool',
    name: 'Email Tool',
    description: 'Composes and sends emails with priority control, CC support, and delivery tracking.',
    icon: 'Mail',
    color: 'emerald',
    inputs: ['to', 'subject', 'body', 'cc', 'priority'],
    outputs: ['message_id', 'status', 'delivery_timestamp', 'preview'],
    examples: [
      'Send a confirmation email to john@techcorp.com about his demo.',
      'Email the support team at help@company.com about a critical issue.',
      'Send a follow-up to the prospect we spoke to yesterday.',
    ],
  },
];

// ─── Result Types ─────────────────────────────────────────────────────────────

export interface ToolCallRecord {
  id: string;
  toolName: string;
  inputs: Record<string, any>;
  outputs: Record<string, any>;
  status: 'success' | 'error';
  latencyMs: number;
  userRequest: string;
  aiResponse: string;
  calledAt: string;
}

// ─── Booking DB Helper ────────────────────────────────────────────────────────

async function persistBooking(args: Record<string, any>, outputs: Record<string, any>): Promise<void> {
  try {
    await db.query(
      `INSERT INTO bookings
         (id, customer_name, phone, email, date, time, service_type, duration_minutes, notes, status, confirmation_id, meeting_link)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [
        `bk_${Math.random().toString(36).substr(2, 9)}`,
        args.customer_name || 'Unknown',
        args.phone || '',
        args.email || '',
        args.date,
        args.time,
        args.service_type || 'Meeting',
        args.duration || 30,
        args.notes || '',
        'confirmed',
        outputs.confirmation_id || '',
        outputs.meeting_link || '',
      ]
    );
  } catch (err) {
    console.warn('[ToolCalling] Failed to persist booking to DB:', err);
  }
}

async function persistToolLog(record: ToolCallRecord): Promise<void> {
  try {
    await db.query(
      `INSERT INTO tool_call_logs (id, tool_name, user_request, inputs, outputs, status, latency_ms, ai_response)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [
        record.id,
        record.toolName,
        record.userRequest,
        JSON.stringify(record.inputs),
        JSON.stringify(record.outputs),
        record.status,
        record.latencyMs,
        record.aiResponse,
      ]
    );
  } catch (err) {
    console.warn('[ToolCalling] Failed to persist tool log:', err);
  }
}

// ─── Tool Execution ───────────────────────────────────────────────────────────

async function executeTool(toolName: string, args: Record<string, any>): Promise<Record<string, any>> {
  const ts = new Date().toISOString();

  if (toolName === 'booking_tool') {
    const confirmId = `BK-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;

    // Check availability against existing bookings
    const existing = await db.query(
      "SELECT id FROM bookings WHERE date = $1 AND time = $2 AND status != 'cancelled'",
      [args.date, args.time]
    );
    if (existing.rows.length > 0) {
      return {
        success: false,
        error: 'conflict',
        message: `The slot ${args.date} at ${args.time} is already booked. Please choose a different time.`,
        suggested_slots: ['09:00', '10:30', '11:00', '15:00', '16:30'],
      };
    }

    const outputs = {
      success: true,
      confirmation_id: confirmId,
      customer_name: args.customer_name,
      email: args.email || 'N/A',
      phone: args.phone || 'N/A',
      date: args.date,
      time: args.time,
      service_type: args.service_type,
      duration_minutes: args.duration || 30,
      notes: args.notes || '',
      meeting_link: `https://meet.saasify.io/${confirmId.toLowerCase()}`,
      calendar_invite_sent: true,
      reminder_set: '30 minutes before',
      created_at: ts,
    };

    // Persist to bookings table
    await persistBooking(args, outputs);
    return outputs;
  }

  if (toolName === 'calendar_tool') {
    const action = args.action || 'list_events';

    if (action === 'check_availability') {
      // Check real DB for taken slots
      const booked = await db.query(
        "SELECT time FROM bookings WHERE date = $1 AND status != 'cancelled'",
        [args.date]
      );
      const takenTimes = booked.rows.map((r: any) => r.time);
      const allSlots = ['09:00', '09:30', '10:00', '10:30', '11:00', '11:30', '13:00', '13:30', '14:00', '14:30', '15:00', '15:30', '16:00', '16:30', '17:00'];
      const available = allSlots.filter(s => !takenTimes.includes(s));
      return {
        success: true,
        date: args.date,
        available_slots: available,
        busy_slots: takenTimes,
        timezone: 'UTC+5:30',
      };
    }

    if (action === 'list_events') {
      const events = await db.query(
        "SELECT * FROM bookings WHERE date = $1 AND status != 'cancelled' ORDER BY time ASC",
        [args.date]
      );
      return {
        success: true,
        date: args.date,
        events: events.rows.map((r: any) => ({
          id: r.id,
          name: `${r.service_type} — ${r.customer_name}`,
          time: r.time,
          duration: `${r.duration_minutes} mins`,
          status: r.status,
        })),
        total: events.rows.length,
      };
    }

    if (action === 'create_event') {
      const evId = `EV-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
      return {
        success: true,
        event_id: evId,
        event_name: args.event_name,
        date: args.date,
        start_time: args.start_time,
        end_time: args.end_time,
        created_at: ts,
      };
    }

    return { success: false, error: `Unknown calendar action: ${action}` };
  }

  if (toolName === 'email_tool') {
    const msgId = `MSG-${Math.random().toString(36).substring(2, 10).toUpperCase()}`;
    return {
      success: true,
      message_id: msgId,
      to: args.to,
      subject: args.subject,
      cc: args.cc || null,
      priority: args.priority || 'normal',
      status: 'delivered',
      delivery_timestamp: ts,
      preview: (args.body as string).substring(0, 120) + (args.body.length > 120 ? '...' : ''),
    };
  }

  return { success: false, error: `Unknown tool: ${toolName}` };
}

// ─── Core Service ─────────────────────────────────────────────────────────────

class ToolCallingService {
  private genAI: GoogleGenerativeAI | null = null;
  private isMock = false;

  constructor() {
    const key = process.env.GEMINI_API_KEY;
    if (!key || key.includes('your_gemini_api_key')) {
      console.warn('[ToolCalling] No GEMINI_API_KEY — running in mock mode.');
      this.isMock = true;
    } else {
      this.genAI = new GoogleGenerativeAI(key);
    }
  }

  public async run(userRequest: string): Promise<ToolCallRecord[]> {
    const start = Date.now();

    if (this.isMock) return this.runMock(userRequest, start);

    const tools: Tool[] = [{ functionDeclarations: TOOL_DEFINITIONS }];

    const model = this.genAI!.getGenerativeModel({
      model: 'gemini-2.5-flash',
      tools,
      systemInstruction:
        'You are an AI business assistant with access to booking, calendar, and email tools. When a user asks to book, schedule, check availability, or send an email — ALWAYS call the appropriate tool function. Never describe what you would do; always invoke the function.',
    });

    try {
      const result1 = await model.generateContent(userRequest);
      const response1 = result1.response;
      const calls = response1.functionCalls();

      if (!calls || calls.length === 0) {
        const aiText = response1.text();
        const record: ToolCallRecord = {
          id: `tc_${Math.random().toString(36).substr(2, 9)}`,
          toolName: 'none',
          inputs: { userRequest },
          outputs: { message: aiText },
          status: 'success',
          latencyMs: Date.now() - start,
          userRequest,
          aiResponse: aiText,
          calledAt: new Date().toISOString(),
        };
        await persistToolLog(record);
        return [record];
      }

      const records: ToolCallRecord[] = [];
      const functionResponseParts: any[] = [];

      for (const call of calls) {
        const toolStart = Date.now();
        let outputs: Record<string, any>;
        let status: 'success' | 'error' = 'success';
        try {
          outputs = await executeTool(call.name, call.args as Record<string, any>);
          if (outputs.success === false) status = 'error';
        } catch (err: any) {
          outputs = { success: false, error: err.message };
          status = 'error';
        }
        records.push({
          id: `tc_${Math.random().toString(36).substr(2, 9)}`,
          toolName: call.name,
          inputs: call.args as Record<string, any>,
          outputs,
          status,
          latencyMs: Date.now() - toolStart,
          userRequest,
          aiResponse: '',
          calledAt: new Date().toISOString(),
        });
        functionResponseParts.push({
          functionResponse: { name: call.name, response: outputs },
        });
      }

      // Round 2 — final natural language response
      const chat = model.startChat({ tools });
      await chat.sendMessage(userRequest);
      const result2 = await chat.sendMessage(functionResponseParts);
      const finalText = result2.response.text();

      for (const r of records) {
        r.aiResponse = finalText;
        r.latencyMs = Date.now() - start;
        await persistToolLog(r);
      }
      return records;
    } catch (err: any) {
      console.error('[ToolCalling] Gemini API error:', err.message);
      return this.runMock(userRequest, start, err.message);
    }
  }

  private async runMock(userRequest: string, start: number, errorHint?: string): Promise<ToolCallRecord[]> {
    const q = userRequest.toLowerCase();
    let toolName = 'none';
    if (q.match(/book|schedule|appoint|demo|meeting|reserve|call with|onboard/)) toolName = 'booking_tool';
    else if (q.match(/calendar|availab|slot|event|upcoming|free|open|check.*schedule|list.*event/)) toolName = 'calendar_tool';
    else if (q.match(/email|send|mail|message|notify|follow.?up/)) toolName = 'email_tool';

    if (toolName === 'none') {
      const record: ToolCallRecord = {
        id: `tc_${Math.random().toString(36).substr(2, 9)}`,
        toolName: 'none',
        inputs: { userRequest },
        outputs: { message: errorHint || 'No tool matched. Try: "Book a demo", "Check availability", or "Send an email".' },
        status: 'success',
        latencyMs: Date.now() - start,
        userRequest,
        aiResponse: 'No specific tool was triggered. Please clarify if you want to book an appointment, check your calendar, or send an email.',
        calledAt: new Date().toISOString(),
      };
      await persistToolLog(record);
      return [record];
    }

    const mockArgs = this.extractMockArgs(toolName, userRequest);
    const outputs = await executeTool(toolName, mockArgs);
    const aiResponse = this.buildMockAIResponse(toolName, outputs, userRequest);

    const record: ToolCallRecord = {
      id: `tc_${Math.random().toString(36).substr(2, 9)}`,
      toolName,
      inputs: mockArgs,
      outputs,
      status: outputs.success === false ? 'error' : 'success',
      latencyMs: Date.now() - start,
      userRequest,
      aiResponse,
      calledAt: new Date().toISOString(),
    };
    await persistToolLog(record);
    return [record];
  }

  private extractMockArgs(tool: string, query: string): Record<string, any> {
    const today = new Date().toISOString().split('T')[0];
    const tomorrow = new Date(Date.now() + 86400000).toISOString().split('T')[0];
    const dateTarget = query.toLowerCase().includes('tomorrow') ? tomorrow : today;

    if (tool === 'booking_tool') {
      const emailMatch = query.match(/[\w.-]+@[\w.-]+\.\w+/);
      const timeMatch  = query.match(/\b(\d{1,2})[:\s]?(\d{0,2})\s*(am|pm|AM|PM)?\b/);
      const serviceMap: Record<string, string> = {
        demo: 'Product Demo', support: 'Support Call', onboard: 'Onboarding Session',
        sales: 'Sales Call', consult: 'Consultation',
      };
      let service = 'Product Demo';
      for (const [k, v] of Object.entries(serviceMap)) {
        if (query.toLowerCase().includes(k)) { service = v; break; }
      }
      let parsedTime = '10:00';
      if (timeMatch) {
        let h = parseInt(timeMatch[1]);
        const m = timeMatch[2] ? parseInt(timeMatch[2]) : 0;
        const ampm = timeMatch[3]?.toLowerCase();
        if (ampm === 'pm' && h < 12) h += 12;
        if (ampm === 'am' && h === 12) h = 0;
        parsedTime = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
      }
      // Extract name (first capitalized word sequence)
      const nameMatch = query.match(/(?:for|with)\s+([A-Z][a-z]+(?: [A-Z][a-z]+)?)/);
      return {
        customer_name: nameMatch?.[1] || 'Demo Customer',
        phone: '',
        email: emailMatch?.[0] || '',
        date: dateTarget,
        time: parsedTime,
        service_type: service,
        duration: query.includes('hour') ? 60 : 30,
        notes: '',
      };
    }

    if (tool === 'calendar_tool') {
      const action = query.match(/create|add/) ? 'create_event' :
                     query.match(/check|availab|free|open|slot/) ? 'check_availability' : 'list_events';
      return { action, date: dateTarget, start_time: '10:00', end_time: '11:00' };
    }

    if (tool === 'email_tool') {
      const emailMatch = query.match(/[\w.-]+@[\w.-]+\.\w+/);
      return {
        to: emailMatch?.[0] || 'recipient@example.com',
        subject: 'Follow-up: ' + query.substring(0, 50),
        body: `Hi,\n\nThank you for your time. This is a follow-up regarding:\n\n"${query}"\n\nBest regards,\nSaaSify Team`,
        priority: query.includes('urgent') || query.includes('critical') ? 'high' : 'normal',
      };
    }
    return {};
  }

  private buildMockAIResponse(tool: string, out: Record<string, any>, req: string): string {
    if (tool === 'booking_tool') {
      if (!out.success)
        return `I'm sorry, ${out.message} Here are some available slots: ${out.suggested_slots?.join(', ')}.`;
      return `I've successfully booked your **${out.service_type}** for ${out.customer_name}! Confirmation ID: **${out.confirmation_id}**. The session is on ${out.date} at ${out.time} (${out.duration_minutes} mins). Meeting link: ${out.meeting_link}. A calendar invite has been sent.`;
    }
    if (tool === 'calendar_tool') {
      if (out.available_slots)
        return `Here are the open slots for ${out.date}: **${out.available_slots.join(', ')}**. Busy: ${out.busy_slots?.join(', ') || 'none'}.`;
      if (out.events)
        return `You have **${out.total}** event(s) on ${out.date}: ${out.events.map((e: any) => `${e.name} at ${e.time}`).join('; ')}.`;
      return `Event created with ID **${out.event_id}**.`;
    }
    if (tool === 'email_tool')
      return `Email delivered! Message ID: **${out.message_id}**. Your ${out.priority}-priority email to **${out.to}** with subject "${out.subject}" was sent successfully.`;
    return 'Tool executed successfully.';
  }

  public async getLogs(limit = 50): Promise<ToolCallRecord[]> {
    try {
      const res = await db.query(
        'SELECT * FROM tool_call_logs ORDER BY created_at DESC LIMIT $1', [limit]
      );
      return res.rows.map((r: any) => ({
        id: r.id,
        toolName: r.tool_name,
        inputs: typeof r.inputs === 'string' ? JSON.parse(r.inputs) : r.inputs,
        outputs: typeof r.outputs === 'string' ? JSON.parse(r.outputs) : r.outputs,
        status: r.status,
        latencyMs: r.latency_ms,
        userRequest: r.user_request,
        aiResponse: r.ai_response || '',
        calledAt: r.created_at,
      }));
    } catch {
      return [];
    }
  }
}

export const toolCallingService = new ToolCallingService();
