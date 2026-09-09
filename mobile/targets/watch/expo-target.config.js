/** @type {import('@bacons/apple-targets').Config} */
module.exports = {
  type: 'watch',
  name: 'HissyCalWatch',
  deploymentTarget: '10.0',
  entitlements: {
    // Same group id as iOS; on watchOS this is a distinct, watch-local container
    // shared between the watch app and its complication extension.
    'com.apple.security.application-groups': ['group.space.halimuyax.hissycal'],
  },
}
