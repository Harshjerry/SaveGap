import base64
import io
import json
import unittest
from unittest.mock import patch

from . import handlers


@patch.dict("os.environ", SAVEGAP_BUCKET="test", VOICE_TOKEN_SECRET="x" * 32)
class HandlerTests(unittest.TestCase):
    @patch("transcribe.handlers.voice.synthesize", return_value=b"mp3")
    def test_streaming(self, synth):
        handlers.prompt_audio.cache_clear()
        self.addCleanup(handlers.prompt_audio.cache_clear)
        def turn(**fields):
            return handlers.advance(handlers.Turn(language="en-IN", **fields))
        with self.assertRaises(ValueError):
            turn(transcript="12345")
        step = turn()
        self.assertTrue(step["streaming"])
        turn()
        synth.assert_called_once()
        with self.assertRaises(ValueError):
            turn(token=step["token"], transcript="12345", audioBase64="YQ==")
        for text in ["12", "01234", "New Delhi", "December 2026", "21", "12919",
                     "Bhopal Junction", "22 December 2026"]:
            step = turn(token=step["token"], transcript=text)
        self.assertEqual(step["values"], [
            "01234", "NDLS", "2026-12-21", "12919", "BPL", "2026-12-22"])

    def test_station_names(self):
        for text, code in [("New Delhi railway station", "NDLS"), ("Hazrat Nizamuddin", "NZM"),
                           ("भोपाल जंक्शन", "BPL"), ("नई दिल्ली", "NDLS"), ("Pune Junction", "PUNE")]:
            self.assertEqual(handlers.parse_answer(text, "hi-IN", ["12002"]), code)
        for text in ("Delhi", "Mumbai", "unknown station", "I don't know"):
            with self.assertRaises(ValueError):
                handlers.parse_answer(text, "en-IN", ["12002"])

    @patch("transcribe.handlers.voice.synthesize", return_value=b"mp3")
    def test_details(self, speak):
        score = {"verdict": "WATCH", "catch_probability": .8, "detailed": True,
                 "arr_station": "NZM", "dep_station": "NDLS",
                 "transfer": {"recommended_mode": "metro", "options": [
                     {"mode": "cab", "available": True, "expected_transfer_min": 44},
                     {"mode": "metro", "available": True, "expected_transfer_min": 29}]},
                 "fallbacks": [{"train_no": "12345", "probability": .7, "name": "Express",
                                "departure": "2026-12-01T10:00:00Z", "from": "NDLS"}]}
        for lang, phrases in [("en-IN", ["metro", "cab", "Alert Me", "03:30 PM"]),
                              ("hi-IN", ["मेट्रो", "कैब", "अलर्ट मी"])]:
            handlers.voice.voice_output(score, lang)
            message = speak.call_args.args[0]
            self.assertLess(message.index(phrases[0]), message.index(phrases[1]))
            for phrase in phrases + ["Express", "1 2 3 4 5"]:
                self.assertIn(phrase, message)

    def test_joined_station(self):
        for text in ("बीपीएल", "बी पीएल", "बी पी एल"):
            self.assertEqual(handlers.parse_answer(text, "hi-IN", [""] * 4), "BPL")

    def test_streaming_hindi_date(self):
        self.assertEqual(handlers.parse_answer("इक्कीस दिसम्बर दो हज़ार छब्बीस", "hi-IN",
                                               ["12002", "NDLS"]), "2026-12-21")

    def test_spoken_dates(self):
        for text in ("twenty first of December twenty twenty six",
                     "December 21st, two thousand and twenty-six",
                     "21 December two zero two six", "21/12/2026", "2026-12-21"):
            self.assertEqual(handlers.parse_answer(text, "en-IN", ["", ""]), "2026-12-21")
        for bad in ("", "December", "31 February 2026", "21 December", None):
            with self.assertRaises(ValueError):
                handlers.parse_answer(bad, "en-IN", ["", ""])
        with self.assertRaises(handlers.voice.MissingDay) as day:
            handlers.parse_answer("February twenty twenty eight", "en-IN", ["", ""])
        self.assertEqual(day.exception.partial, [2, 2028])
        self.assertEqual(handlers.parse_answer("twenty ninth", "en-IN", ["", ""], [2, 2028]), "2028-02-29")

    def test_english_fields(self):
        answers = []
        for text in ("zero one two three four", "N.D.L.S.", "1 March 2027",
                     "12345", "b p l", "March second twenty twenty seven"):
            answers.append(handlers.parse_answer(text, "en-IN", answers))
        self.assertEqual(handlers.voice.voice_input(*answers),
                         ["01234", "NDLS", "2027-03-01", "12345", "BPL", "2027-03-02"])

    @patch("transcribe.handlers.boto3.Session")
    def test_conversation(self, session):
        aws = session.return_value.client.return_value
        aws.synthesize_speech.side_effect = lambda **kw: {"AudioStream": io.BytesIO(b"mp3")}
        def request(expected=200, language="hi-IN", **fields):
            response = handlers.collect({"body": json.dumps(dict(language=language, **fields))}, None)
            self.assertEqual(response["statusCode"], expected)
            return json.loads(response["body"])

        step = request()
        self.assertEqual(step["field"], "train1")
        request(422, token=step["token"] + "x")
        request(422, language="en-IN", token=step["token"])
        missing = request(token=step["token"], audioBase64="")
        self.assertEqual(missing["field"], "train1")
        self.assertTrue(missing["retry"])
        turns = [
            ("train1", "123"), ("train1", "०१२३४"),
            ("train1_start_station", ""), ("train1_start_station", "एन डी एल एस"),
            ("train1_start_date", "दिसंबर दो हजार छब्बीस"),
            ("train1_start_date", "३२"), ("train1_start_date", "इक्कीस"),
            ("train2", "01234"), ("train2", "12919"),
            ("train2_start_station", "बीपीएल"),
            ("train2_start_date", "बाईस दिसंबर दो हज़ार छब्बीस"),
        ]
        for field, text in turns:
            self.assertEqual(step["field"], field)
            self.assertEqual(base64.b64decode(step["promptBase64"]), b"mp3")
            pending = request(202, token=step["token"], format="webm", audioBase64="YQ==")
            self.assertEqual(aws.start_transcription_job.call_args.kwargs["LanguageCode"], "hi-IN")
            aws.get_transcription_job.side_effect = [
                {"TranscriptionJob": {"TranscriptionJobStatus": s}} for s in ("IN_PROGRESS", "COMPLETED")]
            self.assertEqual(request(202, token=pending["token"]), pending)
            data = {"results": {"transcripts": [{"transcript": text}]}}
            aws.get_object.return_value = {"Body": io.BytesIO(json.dumps(data).encode())}
            step = request(token=pending["token"])
            if text in ("123", "", "दिसंबर दो हजार छब्बीस", "३२", "01234"):
                self.assertTrue(step["retry"])
        self.assertEqual(step, {"status": "done", "values": [
            "01234", "NDLS", "2026-12-21", "12919", "BPL", "2026-12-22"]})
        self.assertEqual(aws.delete_object.call_count, 2 * len(turns))
        self.assertEqual(aws.delete_transcription_job.call_count, len(turns))

    @patch("transcribe.handlers.voice.synthesize", return_value=b"mp3")
    def test_output(self, synth):
        result = handlers.speak({"queryStringParameters": {"language": "en-IN"},
                                 "body": '{"verdict":"SAFE","catch_probability":0.95}'}, None)
        self.assertEqual(result["headers"]["content-type"], "audio/mpeg")
        self.assertTrue(result["isBase64Encoded"])
        self.assertEqual(base64.b64decode(result["body"]), b"mp3")
        self.assertIn("95 percent", synth.call_args.args[0])

    @patch("transcribe.handlers.voice.synthesize", return_value=b"mp3")
    def test_verdict_reason_voice(self, synth):
        handlers.voice.voice_output(
            {"verdict": "WATCH", "catch_probability": 0.99, "margin_min": 56,
             "verdict_reason": {"code": "no_live_data", "summary": "scheduled"}}, "en-IN")
        self.assertIn("Live status is not ready yet", synth.call_args.args[0])
        handlers.voice.voice_output(
            {"verdict": "WATCH", "catch_probability": 0.99, "margin_min": 56,
             "verdict_reason": {"code": "no_live_data", "summary": "scheduled"}}, "hi-IN")
        self.assertIn("लाइव स्थिति अभी उपलब्ध नहीं है", synth.call_args.args[0])
