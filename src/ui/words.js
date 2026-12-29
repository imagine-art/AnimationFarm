// What the page says when something goes wrong.
const WORDS = {
  VOICE_SLOW: 'This is taking a while on your device. You can save without the voice.',
  VOICE_FAILED: 'The voice did not load. Your reel still works with music.',
  VOICEBOX_CLOSED: 'Voicebox is not open. Open it and try again, or pick another voice.',
  NOT_ENGLISH:
    'The free voice speaks English only. You can add your own audio, or choose No voice under Voice and music.',
  AUDIO_UNREADABLE: 'That file could not be opened. Try an MP3, WAV or M4A.',
  AUDIO_TOO_LONG: 'That audio is longer than 3 minutes. Please use a shorter one.',
  AUDIO_TOO_BIG: 'That file is bigger than 50 MB. Please use a smaller one, like an MP3.',
  PICTURE_UNREADABLE: 'That picture could not be opened. Try a JPG, PNG, WebP or SVG.',
  PICTURE_TOO_BIG: 'That picture is too big. Please use a smaller one.',
  SCRIPT_KIND:
    'That kind of file does not work here. Try a Word document (.docx), a text file, or SRT or VTT subtitles.',
  SCRIPT_UNREADABLE: 'That file could not be opened. Try to save it again, or paste your words.',
  SCRIPT_EMPTY: 'There are no words in that file.',
  SCRIPT_TOO_BIG: 'That file is bigger than 25 MB. Paste your words instead.',
  LOOK_FAILED: 'The 3D look did not load. Check your connection and pick it again.',
  MUSIC_UNREADABLE: 'That music could not be opened. Try an MP3, WAV or M4A.',
  MUSIC_TOO_LONG: 'That track is longer than 10 minutes. Please use a shorter one.',
  MUSIC_TOO_BIG: 'That file is bigger than 50 MB. Please use a smaller one, like an MP3.',
  NO_ENCODER: 'This browser cannot save video. Open this page in Chrome, Edge or Safari 26.',
  SAVE_FAILED: 'The video did not finish. Close other tabs and press Save video again.',
  AI_BUSY: 'The free AI service is busy. Try again in a minute, or use another way below.',
  HELPER_CLOSED: 'The app on your computer was closed. Open AnimationFarm again and try once more.',
  WRITER_FAILED: 'The writer on this computer stopped. Close other big programs and try again.',
  WRONG_FILE: 'The download was damaged, so we threw it away. Try again.',
  NO_ROOM: 'Your disk is full. The free writer needs about 4 GB.',
  WRITER_KEY: 'That key did not work. Check it and try again.',
  NO_BALANCE: 'That key did not work. Check it and try again.', // the plan has no words of its own for this yet
  KEY_REFUSED: 'ImagineArt did not accept that key.',
  NO_CREDITS: 'Your ImagineArt account needs more credits.',
  FILM_STOPPED: 'Stopped. Try again to pick up your saved clips.',
  FILM_FAILED: 'ImagineArt could not finish the video. Try again to pick up your saved clips.',
  FILM_STORAGE: 'Allow browser storage so AnimationFarm can save your ImagineArt jobs before spending credits.',
  FILM_UNCERTAIN:
    'ImagineArt may have accepted a clip before the connection ended. Check your ImagineArt generation history for the result.',
  FILM_NOT_FOUND:
    'ImagineArt could not find a saved clip. Use a key from the original account or check your generation history.',
};

// Modules throw errors with a short code. An error without a known code gets the words of `otherwise`.
export const wordsFor = (error, otherwise) => WORDS[error?.code] ?? WORDS[otherwise];
