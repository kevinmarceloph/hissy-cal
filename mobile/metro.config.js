// Watch the symlinked shared package (file:../packages/shared) so Metro picks up
// edits to it and can resolve its TS source.
const { getDefaultConfig } = require('expo/metro-config')
const path = require('path')

const config = getDefaultConfig(__dirname)
config.watchFolders = [path.resolve(__dirname, '../packages/shared')]
module.exports = config
