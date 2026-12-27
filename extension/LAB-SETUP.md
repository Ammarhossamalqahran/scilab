# Lab setup: forcing the exam extension on every machine

A student cannot remove or disable an extension a lab policy forces, which is the point: on a lab machine
the guard is always there.

## What the admin needs

1. The extension id. If it is published, it is in the store URL. If it is loaded unpacked for now, open
   `chrome://extensions` on one machine and copy the id under the extension's name.
2. The policy file in this folder, `policy.json`, with `EXTENSION_ID` replaced everywhere it appears.
3. Admin rights on the machines, and Chrome joined to the domain, or Chrome Enterprise enrolled.

## Windows (domain, Group Policy)

Copy `policy.json` to the machines and import it under
`Computer Configuration > Administrative Templates > Google Chrome > Extensions`, or drop it as
`C:\ProgramData\Google\Chrome\Policies\managed\policy.json` (Chrome 118 and later reads that folder).
Then check `chrome://policy` shows the policy as applied.

## macOS

`/Library/Managed Preferences/com.google.Chrome.plist`, with the same two keys, deployed by MDM or by hand
on each machine. Check `chrome://policy` after a restart of Chrome.

## Linux

`/etc/opt/chrome/policies/managed/mijharak.json` with the same content. Check `chrome://policy`.

## What this does and does not do

Forcing the install stops a student from turning the guard off on that machine. It does not stop them from
reading the extension's own storage with developer tools, and it does not cover a machine that is not
managed, such as a student's own laptop. For those, the extension is installed by hand and the server-side
checks are what hold.
