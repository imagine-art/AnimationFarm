# Try AnimationFarm on a real device

Use v0.4.2 or newer for these checks. Try the web build in Safari on an iPhone and a Mac, then Chrome on Android. Repeat on a computer with the desktop build from the same source. Record the device, browser version, build and any step that fails.

Open a new tab. Rotate the phone or resize the window. Nothing should scroll sideways.

On a phone, open **Export** and scroll down. As soon as the reel has left the screen, a small one should appear in the left corner below the search bar. It should not cover a switch. Turn **Show captions in the video** off and on. The small reel should change at once, and pressing it should pause and play. Scroll back up. The reel should return to its place without a jump.

## Make a video

1. On the homepage, press a creator's card. A window should open on the same page, with the real profile and the best videos. Play one. Close the window and check that you are where you were. **See profile** should be the only way to Instagram.
2. Press **Create a video like this**. The board should name the creator and ask only what the video is about and where to make it. Press **Create video** with nothing written: it should ask for the words.
3. Type an idea without a full stop and press **Create video**. Without an account it should ask who writes the script. Under **Use another AI chat**, copy the request, paste a few numbered sentences as the answer and go on. The video should start by itself, without the numbers.
4. Press **Change the words**, then **Change**, and pick Paper cutouts. Without WebGL 2, Toy worlds and Claymation should only be there as files. The line under the button should say what happens and what it costs.
5. On the website, choose **My computer** and **Both**. The button should lead to the desktop app.
6. Open **Voice and music**. Try **Preview voice** for Bella, Fenrir and Emma. Each should play a short sample without a download. Try **Play sample** with each music. Choose **No voice, music only** and **Calm**.
7. Press **Create video** and time the first frame. Aim for 15 seconds or less on Android. In **Watch**, tap the reel to pause and resume. Check that the captions fit and that you hear Calm.
8. In **Edit**, try each look. Tap a line and change a picture. Change the words in a different line and make the video again. Your picture should stay.
9. In **Export**, try **Back to editing**, then return and choose **Save video**. Switch to another app briefly and come back. Check the downloaded file for sound, captions and smooth playback at the start, middle and end. If saving fails, check for a useful message.

## Check the downloads

- Swap a picture, add a second one, then use **Undo** and **Redo** on that scene. A change in another scene should stay in place.
- Press **Change** in a scene and choose **Use your own picture**. Try a photo taken with the phone held upright and a logo without a background, in a flat look and in Toy worlds. The photo should stand the right way up. Copy the link and open it: that scene should show one of our pictures.
- Drag the slider to pause on a frame, then press the arrow keys. Each press should move one frame. Download **Cover image** and check that the 1080 × 1920 PNG matches the paused frame. Try a frame with captions and one without.
- Under **Show captions in the video**, press each ready-made style and play a few seconds. On a phone the styles are one row to swipe, and **Customize** opens the menus. The words should stay readable and inside the frame. Then choose **Bottom**, **Large**, a colour and a box. The paused frame should change at once. Save the video and check that it looks the same and that the closing credit is at the top. Open a copied link in a new tab. It should show the same captions.
- Turn off **Show captions in the video**. Save the video and **Captions**. Open the SRT alongside the video in a player that supports subtitles. Check that each line follows the scene changes and that toggling the player’s subtitles hides all captions.
- When the voice is ready, save **Voice only**. Check the pauses against the video. The WAV should contain no music or effects.
- Save **Audio mix** for the same mastered stereo sound as the video, without rendering the pictures. **Music only** and **Effects only** are stereo, time-aligned tracks at their pre-master mix levels; the final loudness processing is shared across all tracks. With no music or no effects, the corresponding button is hidden. While narration is preparing, wait for the audio downloads to become available.

## Check narration and links

- Choose **Use my own audio** and select a short recording of yourself reading the script. Pick **No music**. The captions should follow pauses. The saved video should keep your recording and scene effects without a backing track.
- If **Share** appears after saving, press it and cancel. You should return to the same reel without an error. Choose **Copy a link to this reel** and open it in a new tab. Check the words, look and picture changes. Press **Make your own** and verify that **No music** remains selected and the recording is absent.
- Under **Music**, choose **Use my own music** and select a song. **Play sample** should play it. Make a reel with a voice: the song should stay behind the voice and fade out at the end. Try a loop that is shorter than the reel. The saved video should sound the same. A copied link should use **Match the style**.
- On Wi-Fi, make a short English reel with Bella and Calm. Expect about 86 MB for compatible WebGPU or 178 MB for the CPU. A graphics failure can trigger both downloads. The reel should play with music while you wait, then restart with narration. Wait for **Save video** to replace **Save without the voice** and check the exported narration.
- Copy a link to the narrated reel and open it in a fresh tab. Check that it keeps Calm and omits Bella. Choose **Make your own** and select Bella again on the same site in the same browser profile. If the browser kept the model, the voice menu should say so. See [voice caching](speed.md#built-in-voices) for storage limits.

## Check accessibility

On a Mac with Keyboard Navigation enabled, use Tab and Shift-Tab to reach the controls. Try Left and Right on the step buttons, Home and End to reach the first and last available steps, arrow keys on the looks, Escape in a dialog and Enter to make and save a reel. Keep track of keyboard focus as each step opens.

Turn on Reduce Motion and VoiceOver or TalkBack. Reload. The previews should stay still and the box should open without moving. Check that the reader announces the current step and progress, names each control and lets you read the script, including on a shared link. Restore your settings afterward.
