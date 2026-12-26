# Mijharak exam guard (Chrome extension)

The exam room refuses to open a quiz unless this extension is installed and switched on. The page checks
for it in one place, `src/lib/extensionGate.ts`: it posts a random nonce on the window, and this content
script answers with the nonce, its version and its extension id. A page that gets no answer shows the
student "install the exam extension" instead of opening the quiz.

## Install it (each student, once)

1. Download this `extension` folder (Code → Download ZIP on the repo, then unzip it).
2. In Chrome open `chrome://extensions`, switch on **Developer mode** (top right).
3. Press **Load unpacked** and pick the `extension` folder.
4. Reload the site and start the quiz.

Chrome keeps it installed after that. If the student removes it, the quiz stops opening again.

## If the site must pin one id

Chrome gives an unpacked extension an id derived from its folder path, so every student's id differs.
The page accepts any answering extension today. To pin one build, load the folder once, copy the id from
`chrome://extensions`, and put it in `EXTENSION_ID` in `src/lib/extensionGate.ts`; that file is the only
place the site needs to change.

## Publishing to the Chrome Web Store instead

A store listing needs a developer account (one-time $5) and Google's review. Once it is listed, installs
become one click and the folder above is only needed for a private install.
