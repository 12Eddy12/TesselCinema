"""Verify Apps2Samsung XML signatures and payload coverage offline. No private keys."""
from base64 import b64decode
from hashlib import sha512
from pathlib import Path
import sys
from zipfile import ZipFile
from cryptography import x509
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import padding
from lxml import etree

def canonical(element):
    return etree.tostring(element,method='c14n',exclusive=True)

with ZipFile(sys.argv[1]) as pkg, ZipFile(Path(__file__).with_name('Cinema-unsigned.wgt')) as original:
    expected=set(original.namelist())
    assert len(pkg.namelist())==len(expected)+2
    assert all(original.read(name)==pkg.read(name) for name in expected)
    for name in ['author-signature.xml','signature1.xml']:
        root=etree.fromstring(pkg.read(name))
        info=root.find('{*}SignedInfo')
        cert=x509.load_der_x509_certificate(b64decode(root.findtext('.//{*}X509Certificate')))
        cert.public_key().verify(b64decode(root.findtext('{*}SignatureValue')),canonical(info),padding.PKCS1v15(),hashes.SHA512())
        refs=set()
        for ref in info.findall('{*}Reference'):
            uri=ref.get('URI')
            if uri.startswith('#'):
                # The properties reference uses inclusive C14N (no xml:base here).
                prop=root.find(".//*[@Id='"+uri[1:]+"']")
                data=etree.tostring(etree.fromstring(etree.tostring(prop)),method='c14n')
            else:
                refs.add(uri)
                data=pkg.read(uri)
            assert sha512(data).digest()==b64decode(ref.findtext('{*}DigestValue')),uri
        assert refs==expected
        expected.add(name)
        print(name,'OK,',len(refs),'files')
    assert set(pkg.namelist())==expected
    print('All signed payload bytes match the tested build')
