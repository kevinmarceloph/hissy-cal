// Xcode 26.2's Swift compiler enforces strict concurrency diagnostics that
// expo-modules-jsi (SDK 57) doesn't satisfy yet ("sending X risks data races").
// Pin that pod to minimal strict-concurrency until Expo ships a fix. Pairs with
// patches/expo-modules-jsi (SWIFT_RETURNS_RETAINED on constructors, rejected by
// the new clang).
const { withPodfile } = require('expo/config-plugins')

const INJECT = `
    fix_projects = installer.respond_to?(:generated_projects) ? (installer.generated_projects + [installer.pods_project]).compact.uniq : [installer.pods_project]
    fix_projects.each do |proj|
      proj.targets.each do |t|
        if t.name == 'ExpoModulesJSI'
          t.build_configurations.each do |bc|
            bc.build_settings['SWIFT_VERSION'] = '5.0'
            bc.build_settings['SWIFT_STRICT_CONCURRENCY'] = 'minimal'
          end
        end
      end
    end`

module.exports = function withXcode26Fixes(config) {
  return withPodfile(config, c => {
    const marker = 'post_install do |installer|'
    if (!c.modResults.contents.includes('SWIFT_STRICT_CONCURRENCY')) {
      c.modResults.contents = c.modResults.contents.replace(marker, marker + INJECT)
    }
    return c
  })
}
