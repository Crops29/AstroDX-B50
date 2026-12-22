"""Build the local editor/query index from public catalog JSON, never from player data."""
import json
import sys
import unicodedata
from pathlib import Path


def key(value):
    return ''.join(unicodedata.normalize('NFKC', value).lower().split())


def load(name):
    return json.loads(Path(name).read_text(encoding='utf-8-sig'))


def build(songs, aliases, dx):
    names = {song['id']: song['title'] for song in songs['songs']}
    terms = {}

    def add(number, values):
        if number not in names:
            return
        bucket = terms.setdefault(number, {})
        for value in values:
            if not isinstance(value, str) or not 0 < len(value.strip()) <= 100:
                continue
            if key(value) != key(names[number]):
                bucket.setdefault(key(value), value.strip())

    for row in aliases['aliases']:
        add(row['song_id'], row['aliases'])
    for song in dx['songs']:
        for sheet in song['sheets']:
            number = sheet.get('internalId')
            if not isinstance(number, int) or not 0 < number < 20000:
                continue
            number %= 10000
            title = song['title']
            if key(names.setdefault(number, title)) == key(title):
                add(number, song.get('searchAcronyms') or [])
    # Include titles without aliases to avoid guessing when several songs share a title.
    return [[n, names[n], list(terms.get(n, {}).values())] for n in sorted(names)]


if __name__ == '__main__':
    if len(sys.argv) != 4:
        raise SystemExit('Usage: python tools/aliases.py lxns-all.json lxns-alias.json dxdata.json')
    rows = build(*(load(arg) for arg in sys.argv[1:]))
    dest = Path(__file__).resolve().parents[1] / 'data/aliases.json'
    dest.write_text('[\n' + ',\n'.join(json.dumps(row, ensure_ascii=False) for row in rows) + '\n]\n',
                    encoding='utf-8', newline='\n')
    print(sum(bool(row[2]) for row in rows), 'songs with', sum(len(row[2]) for row in rows), 'aliases')
