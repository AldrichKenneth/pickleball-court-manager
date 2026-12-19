// Longest text each field accepts. These mirror the server (see server/src/lib/schemas.js and the route files), which is
// the one that actually enforces them: the forms only stop typing at the limit so nobody finds out after pressing Save.
export const LIMITS = {
  courtName: 60,
  courtNotes: 300,
  customerName: 80,
  customerContact: 40,
  customerEmail: 254,
  customerNotes: 120,
  addonName: 60,
  referenceNo: 60,
  bookingNotes: 300,
  reason: 200, // cancel, void and delete reasons
  userName: 80,
  username: 30,
  loginUsername: 60,
  loginPassword: 200,
  settingsDetail: 120, // venue name, address, contact number, Facebook page, booking link
};
