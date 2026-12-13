# Terminál-szabályok (Windows / PowerShell) – KÖTELEZŐ

`node`/`git` beragadhat. Korábbi tanulságok; ne kérdezd újra, tartsd be.

- **Git**: mindig `git --no-pager <alparancs>`.
  Állítsd: `$env:GIT_PAGER='cat'; $env:GIT_EDITOR='true'; $env:GIT_TERMINAL_PROMPT='0'`.
  Commit üzenet `-m`-mel. Commit bodyban ne legyen PowerShell backtick-es `n`
  (CRLF-et ír, teljes fájlos diff).
- **Node**: jsdom `setTimeout` életben tartja; a szkript végén `process.exit(0)`.
  Hosszú futás:
  ```powershell
  $p = Start-Process node -ArgumentList 'test.js' -NoNewWindow -PassThru `
       -RedirectStandardOutput out.txt -RedirectStandardError err.txt
  if (-not $p.WaitForExit(30000)) { $p.Kill(); 'TIMEOUT' }
  Get-Content out.txt -Encoding UTF8
  ```
  `git push`: `Start-Process git -ArgumentList 'push','origin','main'` +
  `WaitForExit(90000)`.
- Ne futtass `node -e "..."` + `Select-String -Context` kombót. Írj `.js` fájlt,
  `Start-Process`-szel futtasd.
- Konzol nem UTF-8: az ékezetek hibás megjelenése csak megjelenítési hiba.
- Sorvég **LF**. PowerShell-írás után normalizáld:
  `node -e "const fs=require('fs');const p='x';fs.writeFileSync(p,fs.readFileSync(p,'utf8').replace(/\r\n/g,'\n'))"`,
  majd `git add`.
