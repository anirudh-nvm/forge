const { withEntitlementsPlist } = require("expo/config-plugins");

/**
 * Forge's reminders are set by the phone itself, so it needs no push messages.
 * Asking Apple for them anyway means a free account can't put Forge on a phone.
 */
module.exports = (config) =>
  withEntitlementsPlist(config, (ios) => {
    delete ios.modResults["aps-environment"];
    return ios;
  });
