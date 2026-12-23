package io.github.raincoatui.hearing;

import android.media.AudioFormat;
import android.speech.tts.SynthesisCallback;
import android.speech.tts.SynthesisRequest;
import android.speech.tts.TextToSpeech;
import android.speech.tts.TextToSpeechService;
import android.util.Log;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * The speech engine that TalkBack hands its words to. It writes them to the log, one JSON object to
 * a line, and says them in silence that lasts about as long as the words would. The time matters:
 * TalkBack cuts off speech that is still going on when something else is to be said, and a toast
 * that is announced over the name of a button is only heard to be cut off if the name takes time.
 */
public final class Engine extends TextToSpeechService {
    private static final String TAG = "Hearing";
    private static final int RATE = 16000;
    /** Brisk, as people who use a screen reader every day have it. */
    private static final int MS_PER_CHARACTER = 30;

    private volatile String[] language = {"eng", "USA", ""};
    private volatile boolean stopped;

    @Override
    protected int onIsLanguageAvailable(String lang, String country, String variant) {
        return TextToSpeech.LANG_COUNTRY_AVAILABLE;
    }

    @Override
    protected String[] onGetLanguage() {
        return language;
    }

    @Override
    protected int onLoadLanguage(String lang, String country, String variant) {
        language = new String[] {lang, country, variant};
        return TextToSpeech.LANG_COUNTRY_AVAILABLE;
    }

    @Override
    protected void onStop() {
        stopped = true;
    }

    @Override
    protected void onSynthesizeText(SynthesisRequest request, SynthesisCallback callback) {
        stopped = false;
        String text = request.getCharSequenceText().toString();
        write("says", text, request.getLanguage());
        callback.start(RATE, AudioFormat.ENCODING_PCM_16BIT, 1);
        byte[] silence = new byte[RATE / 10 * 2]; // a tenth of a second
        for (int left = text.length() * MS_PER_CHARACTER; left > 0 && !stopped; left -= 100) {
            if (callback.audioAvailable(silence, 0, silence.length) != TextToSpeech.SUCCESS) break;
            try {
                Thread.sleep(100);
            } catch (InterruptedException e) {
                break;
            }
        }
        write(stopped ? "cut off" : "said", text, request.getLanguage());
        callback.done();
    }

    private static void write(String what, String text, String language) {
        try {
            Log.i(TAG, new JSONObject().put("what", what).put("text", text).put("language", language).toString());
        } catch (JSONException e) {
            throw new IllegalStateException(e);
        }
    }
}
