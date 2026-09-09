/** @type {import('@bacons/apple-targets').Config} */
module.exports = {
  type: 'watch-widget',
  name: 'HissyCalComplication',
  bundleIdentifier: 'space.halimuyax.hissycal.watch.complication',
  deploymentTarget: '10.0',
  entitlements: {
    'com.apple.security.application-groups': ['group.space.halimuyax.hissycal'],
  },
}
