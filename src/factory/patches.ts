/**
 * Patch registry — collects all per-service patches.
 * Import this to get the complete patch map for the generator.
 */

import { gmailPatch } from '../services/gmail/patch.js';
import { calendarPatch } from '../services/calendar/patch.js';
import { drivePatch } from '../services/drive/patch.js';
import { meetPatch } from '../services/meet/patch.js';
import { docsPatch } from '../services/docs/patch.js';
import { sheetsPatch } from '../services/sheets/patch.js';
import { slidesPatch } from '../services/slides/patch.js';
import type { ServicePatch } from './types.js';

export const patches: Record<string, ServicePatch> = {
  gmail: gmailPatch,
  calendar: calendarPatch,
  drive: drivePatch,
  meet: meetPatch,
  docs: docsPatch,
  sheets: sheetsPatch,
  slides: slidesPatch,
};
