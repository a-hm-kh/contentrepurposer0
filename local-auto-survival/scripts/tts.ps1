param(
  [string]$OutputPath = "",
  [string]$VoiceName = "",
  [switch]$ListVoices
)
$ErrorActionPreference = "Stop"
try {
  Add-Type -AssemblyName System.Speech
  $synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
  if ($ListVoices) {
    $voices = @($synth.GetInstalledVoices() | ForEach-Object {
      [PSCustomObject]@{
        name = $_.VoiceInfo.Name
        culture = $_.VoiceInfo.Culture.Name
        gender = $_.VoiceInfo.Gender.ToString()
      }
    })
    ConvertTo-Json -InputObject $voices -Compress
    exit 0
  }
  if ([string]::IsNullOrWhiteSpace($OutputPath)) { throw "OutputPath is required." }
  $text = [Console]::In.ReadToEnd()
  if ([string]::IsNullOrWhiteSpace($text)) { throw "Narration text is empty." }
  if (-not [string]::IsNullOrWhiteSpace($VoiceName)) {
    $synth.SelectVoice($VoiceName)
  }
  $synth.Rate = 0
  $synth.Volume = 100
  $synth.SetOutputToWaveFile($OutputPath)
  $synth.Speak($text)
  $synth.SetOutputToNull()
  $synth.Dispose()
  Write-Output "OK"
  exit 0
} catch {
  [Console]::Error.WriteLine($_.Exception.Message)
  exit 1
}