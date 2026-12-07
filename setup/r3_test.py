import contextlib
import io
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import section_checks as checks

class Reports(unittest.TestCase):
    def test_multiple_periods(self):
        self.assertFalse(checks.correct({"answer":30}, "30..."))
        self.assertTrue(checks.correct({"answer":30}, "30."))
        self.assertTrue(checks.correct({"answer":30}, "30.0."))
        self.assertFalse(checks.correct({"answer":30}, "30.."))
    def test_missing(self):
        self.assertFalse(checks.correct({"answer":30}, None))
    def test_partial_write(self):
        with tempfile.TemporaryDirectory() as d, patch.object(checks, "REPORTS", Path(d)):
            with self.assertRaises(TypeError): checks.record("test", {"bad":object()})
            self.assertEqual(list(Path(d).iterdir()), [])
    def test_atomic_publication(self):
        with tempfile.TemporaryDirectory() as d, patch.object(checks, "REPORTS", Path(d)):
            dump=json.dump
            def during(data, fp, **kwargs):
                self.assertEqual(list(Path(d).glob("*.json")), [])
                return dump(data, fp, **kwargs)
            with patch.object(json,"dump",during), contextlib.redirect_stdout(io.StringIO()):
                checks.record("test", {"correct":29})
            self.assertEqual(json.loads(next(Path(d).glob("*.json")).read_text()), {"correct":29})
    def test_optional_timings(self):
        replies=iter([None, {"predicted_per_second":"invalid"}, {"predicted_per_second":False}, {"predicted_per_second":float("inf")},{"predicted_per_second":3.0}])
        saved=[]
        def reply(*args):
            return {"output":"1","seconds":1.0,"finish":"stop","timings":next(replies)}
        with patch.object(checks,"BANK",[{"answer":1,"question":"one"}]*5),patch.object(checks,"session",return_value=("","")),patch.object(checks,"request",return_value={"data":[{"id":"td-desk"}]}),patch.object(checks,"complete",reply),patch.object(checks,"record",lambda k,v:saved.append(v)),contextlib.redirect_stdout(io.StringIO()):
            checks.economics()
        json.dumps(saved, allow_nan=False)
        self.assertEqual((saved[0]["correct"],saved[0]["median_decode_tokens_per_second"]),(5,3.0))

if __name__=="__main__": unittest.main()
