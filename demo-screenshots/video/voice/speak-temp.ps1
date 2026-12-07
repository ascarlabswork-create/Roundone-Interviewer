
Add-Type -AssemblyName System.Speech
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
$s.Rate = -1
try { $s.SelectVoiceByHints([System.Speech.Synthesis.VoiceGender]::Female) } catch {}
$s.SetOutputToWaveFile('D:\roundone\Interviewer\demo-screenshots\video\voice\16.wav')
$s.Speak(@'
jobround.ai — candidates at www.jobround.ai, interviewers at experts.jobround.ai. Practice with people who hire.
'@)
$s.Dispose()
