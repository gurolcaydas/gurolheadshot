# Gürol 3D

Fotoğraftan üretilmiş, döndürülebilir ve yakınlaştırılabilir 3D büst.

İki sürüm var:

- `index.html`: hazır modeli (`models/gurol.glb`) gösterir.
- `kod.html`: büstü model dosyası olmadan, doğrudan Three.js koduyla kurar.

Yerelde açmak için: `python3 -m http.server` çalıştır, sonra http://localhost:8000 veya http://localhost:8000/kod.html adresine git.

- `models/gurol.glb`: 3D model
- `kod/bust.js`: yüz, sakal, kaş ve tişörtü kuran kod
- `kod/olculer.js`: `models/gurol.glb` üzerinden çıkarılan baş ölçüleri
- `vendor/three/`: three.js r180 (MIT)
