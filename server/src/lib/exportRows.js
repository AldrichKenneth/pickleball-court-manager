// What each CSV export contains: column titles and where each value comes from. Pure, so it is unit tested.
import { hourLabel } from './dates.js';

const STATUS = { reserved: 'Reserved', completed: 'Completed', no_show: 'No-show', cancelled: 'Cancelled' };
const PAYMENT = { unpaid: 'Unpaid', partial: 'Partly paid', paid: 'Paid' };

export const addOnsText = (addOns = []) => addOns.map((a) => `${a.name} x${a.qty}`).join('; ');

export const reservationColumns = [
  { header: 'Code', value: (r) => r.reservationCode },
  { header: 'Date', value: (r) => r.date },
  { header: 'Start', value: (r) => hourLabel(r.startHour) },
  { header: 'End', value: (r) => hourLabel(r.endHour) },
  { header: 'Hours', value: (r) => r.hours },
  { header: 'Court', value: (r) => r.court?.name },
  { header: 'Customer', value: (r) => r.customer?.fullName },
  { header: 'Contact', value: (r) => r.customer?.contactNumber },
  { header: 'Status', value: (r) => STATUS[r.status] ?? r.status },
  { header: 'Payment', value: (r) => PAYMENT[r.paymentStatus] ?? r.paymentStatus },
  { header: 'Total (PHP)', value: (r) => r.totalAmount },
  { header: 'Paid (PHP)', value: (r) => r.amountPaid },
  { header: 'Balance (PHP)', value: (r) => r.balance },
  { header: 'Refund due (PHP)', value: (r) => r.refundDue },
  { header: 'Add-ons', value: (r) => addOnsText(r.addOns) },
  { header: 'Notes', value: (r) => r.notes },
  { header: 'Cancel reason', value: (r) => r.cancelReason },
];

export const revenueColumns = (groupBy) => [
  { header: groupBy === 'month' ? 'Month' : 'Date', value: (b) => b.key },
  { header: 'Payments', value: (b) => b.count },
  { header: 'Collected (PHP)', value: (b) => b.total },
];

export const utilizationColumns = [
  { header: 'Court', value: (c) => c.name },
  { header: 'Type', value: (c) => c.type },
  { header: 'Status', value: (c) => c.status },
  { header: 'Booked hours', value: (c) => c.bookedHours },
  { header: 'Available hours', value: (c) => c.availableHours },
  // Empty for courts under maintenance (nothing was available), same as the screen's dash.
  { header: 'Utilization (%)', value: (c) => c.utilization },
];

export const unpaidColumns = [
  { header: 'Code', value: (r) => r.reservationCode },
  { header: 'Date', value: (r) => r.date },
  { header: 'Start', value: (r) => hourLabel(r.startHour) },
  { header: 'Court', value: (r) => r.court?.name },
  { header: 'Customer', value: (r) => r.customer?.fullName },
  { header: 'Contact', value: (r) => r.customer?.contactNumber },
  { header: 'Payment', value: (r) => PAYMENT[r.paymentStatus] ?? r.paymentStatus },
  { header: 'Total (PHP)', value: (r) => r.totalAmount },
  { header: 'Paid (PHP)', value: (r) => r.amountPaid },
  { header: 'Balance (PHP)', value: (r) => r.balance },
  { header: 'Overdue', value: (r) => Boolean(r.overdue) },
];

export const refundColumns = [
  { header: 'Code', value: (r) => r.reservationCode },
  { header: 'Date', value: (r) => r.date },
  { header: 'Start', value: (r) => hourLabel(r.startHour) },
  { header: 'Court', value: (r) => r.court?.name },
  { header: 'Customer', value: (r) => r.customer?.fullName },
  { header: 'Contact', value: (r) => r.customer?.contactNumber },
  { header: 'Refund due (PHP)', value: (r) => r.refundDue },
  { header: 'Cancel reason', value: (r) => r.cancelReason },
];
