# How fast it is

We measured these times on 22 December 2026 in Chrome 159 on a Linux laptop with an Intel Core i5-8350U, Intel UHD 620 graphics and 15 GB of memory. Other programs were open.

## Saving a video

| Look  | Length of the reel | Time to save |
| ----- | -----------------: | -----------: |
| Paper |             30.2 s |   21 to 30 s |
| Toy   |             30.2 s |         33 s |

We used a normal browser window. Paper was saved three times. The quickest was on a cool laptop and the slower two came after an hour of heavy work. Toy was saved once, on the cool laptop. Both reels had music and no voice. The files are about 23 MB.

## A three-minute reel

We packed the app with `npm pack` and ran the archive offline with `npx` in an empty folder. The local page started in 1.2 seconds. This test used Chrome 159 without a visible window on the same Linux laptop.

We repeated one sentence 40 times in Stickman with music only. The preview lasted 180 seconds. From pressing Save video to the download took 226 seconds. Chrome used about 431 MiB before saving and peaked at 970 MiB, counting each process's share of memory every half second. We have not tried a computer with 8 GB of memory.

The MP4 was 134.7 MB. FFprobe counted 5,400 H.264 frames at 1080 by 1920 and 30 frames per second. The stereo AAC track ran at 48 kHz and ended 0.011 seconds after the picture. FFmpeg measured −14.1 LUFS and a true peak of −1.1 dBFS.

## The local download

We extracted the ZIP into a folder with spaces in its name and started it with the Linux launcher and Node.js 26.15.1. The address appeared in under a second. We checked all 79 files served by the helper against the original build. Every file matched.

With outside requests blocked, Chrome opened 30 seconds of test audio in MP3, M4A and WAV formats. We used tones with pauses every three seconds. All six scene checks passed for each file. The WAV export took 72 seconds on a repeat run after an earlier attempt timed out under heavy load. The MP4 had 900 frames, 30.016 seconds of audio and a loudness of −14.0 LUFS.

## Built-in voices

Both the desktop and web builds offer three free English voices. Choose Bella, Fenrir or Emma. **Preview voice** plays a small MP3 bundled with the app. Choosing a voice or playing its sample doesn't start the model download.

### The first narrated reel

Pressing **Create video** with a built-in voice starts the download if the model isn't already available. Your browser gets the runtime from jsDelivr and the model and voice files from Hugging Face. Speech runs on your device.

| How the browser runs the model | Approximate model download |
| ------------------------------ | -------------------------: |
| WebGPU with `shader-f16`       |                      86 MB |
| CPU using WebAssembly          |                     178 MB |

If WebGPU fails during startup, the browser can switch to the CPU and download the 178 MB model as well. The same happens when the graphics chip starts the voice but returns only silence, as an AMD Radeon chip (gcn-5) in a Windows laptop did for us. The app remembers that until the browser is updated, and then tries the chip again. On our connection the CPU model alone took about six and a half minutes to download.

Switching from Bella to Emma can fetch a small file for Emma. Both voices use the same model, as does Fenrir. The app checks the browser cache for the model it expects to use. Even when the model is there, the browser may still need other files from the internet.

The cache belongs to one browser profile and one site. The web app and `localhost` have separate caches. Changing the port on `localhost` also gives you a separate cache. Private browsing can limit storage. Clearing site data or running low on space can remove the files.

### Speech timing

We measured the desktop app on the laptop above. Chrome didn't offer WebGPU there, so these times are for the CPU. They exclude the model download.

| How the voice runs      | Work for one second of speech | Measured over             |
| ----------------------- | ----------------------------: | ------------------------- |
| One processor core      |                         4.9 s | 4 lines, 9.5 s of speech  |
| Several processor cores |                         2.7 s | 8 lines, 17.1 s of speech |

Each way was measured once. At that speed, a script with 30 seconds of speech takes about two and a half minutes with one core and about 80 seconds with several. The reel plays with music while the voice is being made.

In an earlier build we timed three sentences from pressing **Create video** to hearing the voice, with the model already in the browser cache. It took 44 seconds with one core and 31, 33 and 36 seconds with several. Those times include about 4 seconds to start the voice in either case.

We also ran Bella on three sentences in the extracted local edition. With the large model cached, the page reported the reel ready after 122 seconds. Chrome started three WebAssembly workers for the model. Several other browser tests were running on the same laptop throughout this run.

## Listening to your own recording

When you use your own audio or a recorded take, a small speech recognition model hears it, so that each caption starts with the words you said. The browser gets the runtime from jsDelivr, as for the voices, and about 41 MB of model files from Hugging Face. It keeps them in the same cache. The model runs on the processor in a background worker, and the recording stays on your device.

We measured the web build in headless Chrome on a Linux cloud machine with 4 processor cores, with an empty cache and a fast connection. Each recording was measured once, from choosing the file to the note saying that the captions follow your words.

| Recording                      | Time, including the download |
| ------------------------------ | ---------------------------: |
| 15 seconds, the coffee reel    |                         10 s |
| 31 seconds, coffee and octopus |                         17 s |

A recording longer than 28 seconds is heard in parts. Each part ends in the quietest moment, so that no word is cut in two. If listening makes no progress for three minutes, or the model hears too little of the script, the editor uses its estimate from pauses and word lengths.

The model's word times can run late. On these recordings they were about 0.4 seconds behind the voice. The editor measures that from the pauses in the recording and puts each scene change in the pause before its line, as before.

## Not measured

- A computer where Chrome offers WebGPU. The people who made the voice library measured 0.21 seconds of work for one second of speech there. We have not checked that ourselves.
- Phones, Safari, Firefox, Windows and Mac.
