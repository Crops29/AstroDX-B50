"""Exercise the build download paths offline with synthetic bytes."""
import io
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import build


class Response(io.BytesIO):
    def __init__(self, data, status=200, content_range=''):
        super().__init__(data)
        self.status = status
        self.headers = {'Content-Range':content_range}


class TransferTest(unittest.TestCase):
    def exercise(self, responses, expected_requests):
        with tempfile.TemporaryDirectory() as folder, \
             patch.multiple(build, OUT=Path(folder), SIZE=6, EXPECTED=build.digest(b'abcdef')), \
             patch.object(build.time, 'sleep'), \
             patch.object(build.urllib.request, 'urlopen', side_effect=responses) as requests:
            self.assertEqual(build.download(), b'abcdef')
            self.assertEqual([entry.args[0].get_header('Range') for entry in requests.call_args_list],
                             expected_requests)
            self.assertFalse((Path(folder)/'v1.1-download.part').exists())

    def test_resume_with_range(self):
        self.exercise([Response(b'abc'), TimeoutError(), Response(b'def',206,'bytes 3-5/6')],
                      [None,'bytes=3-','bytes=3-'])

    def test_server_without_range_support(self):
        self.exercise([Response(b'abc'), Response(b'abcdef')], [None,'bytes=3-'])

    def test_bad_digest(self):
        self.exercise([Response(b'xxxxxx'), Response(b'abcdef')], [None,None])


if __name__ == '__main__':
    unittest.main()
