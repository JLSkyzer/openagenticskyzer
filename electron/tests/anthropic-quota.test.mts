import { test } from 'node:test';
import assert from 'node:assert/strict';
import Anthropic from '@anthropic-ai/sdk';
import { anthropicError } from '../core/anthropic-provider.mts';
import { QuotaExhaustedError } from '../core/openai-compatible-provider.mts';

test('a spent Claude quota (400 usage limits, 429) moves on to the next provider; another 400 still stops', () => {
  const body = (message: string) => ({ type: 'error', error: { type: 'invalid_request_error', message } });
  const limits = anthropicError(new Anthropic.BadRequestError(400, body('You have reached your specified API usage limits. You will regain access on 2027-01-01 at 00:00 UTC.'), undefined, new Headers()));
  assert.ok(limits instanceof QuotaExhaustedError, limits.message);
  assert.match(limits.message, /usage limits/);
  const credit = anthropicError(new Anthropic.BadRequestError(400, body('Your credit balance is too low to access the Anthropic API.'), undefined, new Headers()));
  assert.ok(credit instanceof QuotaExhaustedError);
  assert.ok(anthropicError(new Anthropic.RateLimitError(429, body('rate limited'), undefined, new Headers())) instanceof QuotaExhaustedError);
  const other = anthropicError(new Anthropic.BadRequestError(400, body('messages: text content blocks must be non-empty'), undefined, new Headers()));
  assert.ok(!(other instanceof QuotaExhaustedError));
});
