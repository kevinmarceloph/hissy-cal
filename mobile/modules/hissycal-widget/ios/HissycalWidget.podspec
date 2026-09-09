Pod::Spec.new do |s|
  s.name           = 'HissycalWidget'
  s.version        = '0.1.0'
  s.summary        = 'HissyCal widget snapshot bridge (App Group + WidgetCenter reload)'
  s.description    = 'Writes the compact today-document into the shared App Group container and reloads the WidgetKit timelines.'
  s.author         = 'HissyCal'
  s.homepage       = 'https://hissycal.onrender.com'
  s.platforms      = { :ios => '15.1' }
  s.source         = { git: '' }
  s.license        = { :type => 'MIT' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }

  s.source_files = '**/*.swift'
end
