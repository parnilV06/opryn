import { InlineKeyboard } from 'grammy';
import { sysCallbacks } from '../callbacks/contracts.js';

/** Account-management keyboards (docs/PRD.MD §5.6). */
export function deleteConfirmKeyboard(): InlineKeyboard {
  return new InlineKeyboard()
    .text('Yes, delete my data', sysCallbacks.deleteConfirm)
    .row()
    .text('Cancel', sysCallbacks.deleteCancel);
}
