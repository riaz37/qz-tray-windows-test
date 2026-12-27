# Finds the button in Chrome's own question by its name, says what it says, and presses it.
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes
$root=[System.Windows.Automation.AutomationElement]::RootElement
$isButton=New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty,[System.Windows.Automation.ControlType]::Button)
$wins=$root.FindAll('Children',(New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ClassNameProperty,'Chrome_WidgetWin_1')))
foreach($w in $wins){ "window: $($w.Current.Name)"
  foreach($t in $w.FindAll('Descendants',[System.Windows.Automation.Condition]::TrueCondition)){ if($t.Current.Name -match 'wants to|device|network|Allow|Block'){ "  $($t.Current.ControlType.ProgrammaticName): $($t.Current.Name)" } }
  foreach($b in $w.FindAll('Descendants',$isButton)){ if($b.Current.Name -match '^Allow'){ "pressing $($b.Current.Name)"; $b.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke(); exit } } }
"no Allow button found"
