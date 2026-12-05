// What holds a message in the input box instead of sending it. Every hold is checked BEFORE the box is emptied, so the
// text (and its files) stay for when the hold is over.

export interface SendGateInput {
  text: string;
  // A send already left the box and send() has not answered yet (two turns at once otherwise, parity row 7).
  sending: boolean;
  running: boolean;
  // A summary rewrites the transcript: a message sent now would be lost in it.
  compacting: boolean;
  // Attached files still being read: sending now would send the message without them.
  readingFiles: number;
}

export type SendBlock = 'empty' | 'sending' | 'running' | 'compacting' | 'reading';

export function sendBlock(input: SendGateInput): SendBlock | null {
  if (!input.text.trim()) return 'empty';
  if (input.sending) return 'sending';
  if (input.running) return 'running';
  if (input.compacting) return 'compacting';
  if (input.readingFiles > 0) return 'reading';
  return null;
}
