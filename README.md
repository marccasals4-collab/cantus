# Cantus

Cançoner litúrgic interactiu i assistent musical per a organistes. Aplicació web progressiva en català, per a ordinador, tauleta i mòbil.

## Començar

1. Obre el **Cançoner**. Entra amb la contrasenya compartida. Per afegir repertori, prem **Importa partitures** o el signe **+**. A la pantalla petita, obre primer el panell de repertori amb la icona de l’esquerra.
2. Tria un fitxer MusicXML, XML o MXL per assajar. També es poden importar PDF i enregistraments. A **Opcions del cant** (···) pots editar autor, referència MD, moment litúrgic, temps, lletra o indicacions, vincular àudio i baixar el MusicXML en la tonalitat de treball.
3. Prem **Reprodueix** o toca una nota per situar el cursor. Les fletxes mouen un compàs i l’espai inicia o pausa la reproducció quan el focus és a la pàgina. El control de mans permet triar un registre d’orgue o piano. Per practicar un fragment, obre la repetició, selecciona el primer i l’últim compàs i activa-la. El nom de la tonalitat restaura l’original.
4. A **Misses**, crea una celebració i afegeix els cants. Pots moure’ls, repetir-los i anotar les estrofes. **Dossier PDF** obre el diàleg d’impressió. Tria A4, desactiva les capçaleres del navegador i escull Desar en PDF. En **Mode missa**, passa de cant amb les fletxes i de pàgina amb Av Pàg i Re Pàg. La pantalla completa i el bloqueig del repòs depenen del navegador.
5. A **Progressions**, tria una cadència o un enllaç, la tònica, el mode i el tempo. Selecciona els acords per veure la posició de les notes al teclat.

## Plantilles de missa

Una missa nova parteix d’una **plantilla** amb els moments en ordre. Toca cada moment buit per triar-hi un cant: surten primer els que hi corresponen. El mode missa i el dossier se salten els moments buits. **Desa com a plantilla** guarda l’estructura d’una missa i, si vols, els cants que es repeteixen cada setmana. Les plantilles són a la llista de **Misses** i se’n poden canviar els moments, l’ordre i els cants.

Les plantilles es desen dins de la llista `masses` del repertori compartit, amb `template: true` i una data passada. Els moments sense cant van a `gaps`, amb la posició (`at`) entre els cants. Així `slots` només apunta a cants existents i el servidor i les versions anteriors continuen obrint el fitxer. Una versió anterior a la 1.4 mostra les plantilles com a misses i perd els moments buits si n’edita el nom.

## Full per a l’assemblea

A la missa, **Full per a l’assemblea** genera un PDF A4 a dues columnes només amb la lletra. El text surt dels MusicXML, amb les estrofes escrites sota la partitura. Repassa’l abans d’imprimir, sobretot on diu «Revisa la lletra». Les correccions es desen al camp `lyrics` del cant i serveixen per a les misses següents. Per als cants que només tenen PDF, cal escriure o enganxar la lletra una vegada.

## Descarrega una partitura

Obre un cant i prem **PDF** al costat del títol. Cantus genera un A4 amb la referència, el títol, l’autoria i els números de pàgina. Per als MusicXML respecta la tonalitat de treball i el botó **Acords**, manté els pentagrames de cada sistema junts i distribueix els blocs llargs de lletra en columnes. El zoom de pantalla no afecta la descàrrega. Per als PDF importats, emmarca les pàgines amb la capçalera del cant. L’original continua disponible a **Opcions del cant**.

## Importa un repertori

A **Importa partitures**, selecciona el ZIP sense descomprimir-lo. S’afegeixen els documents MusicXML i XML i s’ometen els que ja tenen el mateix contingut al cançoner. Les misses i els cants existents es conserven.

Es pot incloure un fitxer opcional `repertori.json` a l’arrel del ZIP amb `version` igual a 1 i una llista `scores` amb una entrada per partitura. Cada entrada ha de contenir `path` amb la ruta dins del ZIP. Admet `sha256`, `title`, `author`, `ref`, `notes`, `moment`, `season`, `also` i `times` (llistes de moments i temps addicionals), `collection` (grup), `forces` (formació) i `keywords`. Al cançoner, obre **Tots els moments** per combinar els filtres disponibles.

## Accés i dades compartides

Totes les persones amb la contrasenya tenen els mateixos permisos de lectura i escriptura sobre les partitures i les misses. Per defecte, la sessió dura fins a 10 hores i es tanca en recarregar la pàgina. En un dispositiu personal, **Recorda’m durant 30 dies** conserva al navegador una sessió signada amb caducitat fixa sense desar la contrasenya. Per sortir, utilitza **Configuració → Tanca la sessió**. Cal connexió per entrar amb la contrasenya.

Amb **Recorda’m durant 30 dies**, la web també s’obre i es pot fer servir sense connexió fins que caduca la sessió. El navegador conserva una còpia xifrada del repertori i prepara els fulls de la pròxima missa. Quan surt **A punt sense connexió**, ja es pot tancar el navegador. Els canvis fets sense connexió queden desats i s’envien quan torna. S’uneixen amb els d’altres dispositius si no toquen el mateix cant o la mateixa missa. En tancar la sessió s’esborra la còpia. Si la sessió caduca o canvia la contrasenya amb canvis pendents, queden xifrats al navegador fins que es torna a entrar. Si hi ha més d’una pestanya, només una conserva la còpia. Sense marcar la casella no es desa cap partitura al navegador. Reserva-la per a ordinadors propis: la clau de la còpia és al mateix perfil del navegador.

Els canvis de repertori, misses, preferits, tonalitat i tempo es desen al servidor. Amb connexió, espera que desaparegui **Desant…** abans de tancar. Cantus comprova si hi ha canvis quan hi tornes i periòdicament fora del mode missa. Pots actualitzar manualment des de **Configuració**. En cas d’edició simultània, baixa els teus canvis abans d’actualitzar. El servidor rebutja les escriptures sobre una versió que ha canviat.

A **Configuració**, **Desa una còpia ZIP** descarrega tot el repertori. A **Versions anteriors** hi ha les darreres 20 còpies disponibles. Substituir el repertori amb una còpia canvia les dades de tothom i requereix confirmació. Pots descarregar les dades locals de l’antiga versió al mateix navegador. No es publiquen automàticament.

El límit del repertori comprimit és de 90 MB. La contrasenya, les claus i els continguts compartits queden fora d’aquest repositori. No hi pugis mai còpies de seguretat. La instal·lació com a aplicació es pot fer des del menú del navegador.

## Abast musical

- Quan una veu de MusicXML no porta barres en un compàs, Cantus agrupa les corxeres i les figures més curtes segons el metre. Respecta les barres escrites, els silencis i els passatges sense compàs. El visor, la impressió i les descàrregues utilitzen la mateixa agrupació. Es conserva el MusicXML original del repertori.
- MusicXML de tipus score-partwise. Si hi ha una part d’orgue o piano amb dos pentagrames, les mans corresponen als dos pentagrames del teclat. Les veus es mostren a la partitura sense duplicar-les a la reproducció. En els altres casos, el primer pentagrama de la primera part es tracta com la mà dreta i la resta com l’esquerra. Es recomana exportar amb dues claus d’orgue o piano, en so real i sense pedal.
- Reproducció local amb Web Audio i tempo constant en negres per minut. L’orgue utilitza enregistraments estèreo de tubs i el piano és sintetitzat. No hi ha connexió MIDI amb instruments externs. Amb **Amb repeticions** activat, la reproducció fa les repeticions, les voltes, D.C., D.S., Fi i coda, i torna a la tornada després de cada estrofa quan la partitura ho indica. El nombre d’estrofes surt de la lletra numerada. Desactiva-ho per tocar la partitura un sol cop en ordre escrit. El botó només apareix si la partitura té salts. La repetició d’un fragment triat segueix l’ordre escrit. No segueix canvis de tempo. No interpreta ornaments, dinàmiques o articulacions complexes.
- La transposició cobreix armadures tonals, notes i símbols d’acord MusicXML. Els acords escrits com a text lliure i el contingut d’un PDF no es transposen. Comprova sempre els arranjaments amb canvis d’armadura, veus o notació especial abans de la celebració.
- El PDF és de lectura i impressió. L’àudio usa el reproductor del navegador, independent de la partitura. Les peces de demostració són exercicis propis, sense correspondència amb números del cantoral.
- Per limitar el consum de memòria, el visor admet fins a 60 pàgines de PDF, 30.000 notes i 20 MB de MusicXML per partitura. Divideix els reculls extensos.

## Orgue de tubs

A **Mans i instrument** pots triar l’**Orgue litúrgic**, que combina els dos registres i dona més presència a la melodia, l’**Orgue suau** per al cant recollit o l’**Orgue ple** per a les parts solemnes. La tria també s’aplica a les progressions harmòniques.

Les mostres són enregistraments de tubs reals de Lars Palo, del joc GrandOrgue demo V1, sota [CC BY-SA 2.5](https://creativecommons.org/licenses/by-sa/2.5/se/). L’autoria, els canvis i les condicions són a [src/pipes/LICENSE.md](src/pipes/LICENSE.md). Els fitxers es distribueixen amb Cantus per poder tocar sense connexió.

Cada registre és un FLAC estèreo amb dotze notes, de la 30 a la 91 en numeració MIDI. Cada nota té l’atac, un bucle d’uns 1,3 segons i el final enregistrat en deixar anar la tecla. `ranks.json` n’indica els punts en segons. En acabar una nota, Cantus enllaça el final en fase amb el so sostingut. Per refer els registres, descodifica els WavPack del paquet `grandorgue-demo` i executa `python3 src/pipes/prepare.py CARPETA`.

Cantus barreja les notes i la reverberació en un fil a part (`src/mixer.ts`), amb uns quatre segons d’antelació. El fil d’àudio només reprodueix blocs acabats, i així un mòbil lent no talla el so. Si el mòbil no hi arriba a temps, la música s’espera i continua al mateix punt.

## Desenvolupament

Amb Node.js 24 i npm, executa les ordres següents.

```sh
npm ci
npm test
npm run dev
```

Després de `npm run build`, `npm run test:offline` comprova l’ús de la web sense connexió amb un servei simulat. Indica el navegador amb la variable `CHROMIUM`.

Per comprovar la PWA de producció, executa `npm run build` i després `npm run preview`. La carpeta `dist` conté els fitxers estàtics, les icones i el service worker amb els recursos versionats. Serveix-la per HTTPS o a localhost. `npm run portable` genera una còpia independent en un sol fitxer HTML per provar-la a l’ordinador. El servidor de producció només permet l’accés des de l’origen autoritzat. Per provar canvis en local, utilitza un servei de prova.

## Publicació

A **Settings → Pages → Build and deployment**, tria **GitHub Actions** com a origen. El flux de publicació de la branca main comprova el projecte amb Node 24, compila i publica només el contingut de dist. També es pot llançar manualment des d’Actions.

React i TypeScript per a la interfície, OpenSheetMusicDisplay per a la notació, PDF.js per a la lectura i pdf-lib per a la descàrrega de partitures, fflate per als fitxers comprimits, Lucide per a les icones, Inter i Source Serif 4 per a la tipografia. Els recursos s’inclouen a la compilació.

## Cantus per a Android

Instal·la la versió 1.1.0 sobre l’anterior i conserva les dades de l’aplicació. Si ja hi havia una sessió de 30 dies, continua sent vàlida fins que caduqui. Per activar la sessió permanent abans, espera que s’hagin sincronitzat els canvis, tanca la sessió i torna a entrar amb connexió i amb **Mantén la sessió oberta**. Reserva aquesta opció per a dispositius personals.

El mòbil desa l’autorització xifrada al dispositiu i renova l’accés al servidor amb connexió. L’inici amb còpia local funciona sense cobertura. En tancar la sessió s’elimina l’autorització local i s’intenta revocar al servidor. En cas de canvi de contrasenya, el servidor rebutja l’autorització anterior quan es recupera la connexió. Les dades locals continuen accessibles en un dispositiu recordat sense xarxa.

El cançoner i les misses se sincronitzen en obrir l’aplicació, recuperar connexió o tornar al primer pla i cada 15 segons durant l’ús. Mentre l’aplicació és en mode missa la partitura es manté estable. Si dos dispositius editen la mateixa versió alhora, desa una còpia dels canvis abans d’actualitzar. El servidor evita sobreescriure’ls.

Mantén premut un cant per obrir les accions ràpides. Al faristol, toca els laterals o llisca per passar full. Amplia amb dos dits i mou la partitura amb un. Toca el centre per restablir l’ampliació. A **Vista** pots desactivar el retall de marges, especialment si hi ha anotacions arran de la vora. L’original imprès es conserva.

A **Configuració → Còpia personal** pots desar un fitxer .cantus xifrat amb una clau pròpia. Inclou el repertori, les misses, les anotacions, les pàgines i les opcions del faristol. Guarda la clau i el fitxer separadament. La recuperació personal conserva el repertori compartit i permet extreure’n una còpia en ZIP per separat. Les còpies automàtiques d’anotacions i preferències són locals i es perden si esborres les dades o desinstal·les l’aplicació.

Les versions noves es comproven automàticament a GitHub Releases amb una memòria cau de 24 hores per consulta correcta. Des de **Configuració → Actualitza Cantus** autoritza la instal·lació des de Cantus quan Android ho demani. L’aplicació descarrega l’APK a la memòria cau privada, verifica el nom del paquet, la versió i el signant i obre l’instal·lador del sistema. Les versions anteriors a la 1.1 s’actualitzen obrint l’APK.

### Compilació i proves del faristol

Per compilar aquesta branca calen Node 24, JDK 21, Android SDK 36 i Build Tools 36.0.0. Defineix JAVA_HOME i ANDROID_HOME abans de compilar.

```sh
npm ci
npm test
npm run build
CHROMIUM=/ruta/al/chromium npm run test:tablet
npx cap sync android
cd android
./gradlew :app:assembleDebug
```

La prova de tauleta executa la interfície de producció amb Chromium, un pont de Capacitor simulat, un PDF de tres pàgines i un MusicXML d’exemple. Intercepta totes les peticions i evita l’accés al repertori real. Comprova l’obertura sense connexió durant una sessió recordada, la tinta local, la rotació, els tocs, les tecles, la represa de la missa, els cants repetits, la sincronització i els conflictes.

L’APK de depuració serveix per a proves internes. La signatura de distribució ha de mantenir-se estable per actualitzar l’aplicació. No hi afegeixis claus ni dades del repertori. Abans de distribuir, comprova el pont natiu i les actualitzacions en Android.

### Controls a la tauleta

- En mode missa, toca el 30 % esquerre per tornar, la zona central fins al 60 % per veure les eines i el 40 % dret per avançar. Amb «Bloqueja» el pedal continua actiu. Per sortir amb el botó Enrere, obre les eines, desbloqueja si cal i torna a prémer Enrere.
- Els pedals que emulen un teclat poden enviar Page Up/Down o les fletxes. Una tecla mantinguda no fa salts successius. Comprova l’assignació del pedal abans de tocar.
- El botó **Vista** tria com es llegeix en horitzontal. «Dos fulls» ho mostra tot sense girar en els cants de dos fulls. «Mig full ampliat» engrandeix la música i avança per parts, sempre entre sistemes. «Un full» mostra el full sencer. Cada dispositiu recorda la seva tria.
- «Gir per meitats» fa el gir en dos tocs. El primer mostra el començament del full següent al lloc de la música ja tocada i no mou la resta. El segon completa el gir. Per tornar enrere n’hi ha prou amb un toc.
- La numeració discreta de dalt a la dreta indica el full. Una fletxa avall vol dir que el full continua.
- Si anotes el segon i gires la tauleta, es conserva aquest full. Les eines d’anotació es poden moure a l’altre extrem de la pantalla.
- Activa «Només llapis» si Android reconeix el llapis com a tal. Si tens un llapis capacitiu passiu que simula un dit, deixa l’opció desactivada. Les anotacions es desen al dispositiu i corresponen a la versió i al transport de la partitura.

### Preparació de la missa

Cantus mostra la pròxima missa al cançoner i en maqueta les partitures quan fa una estona que ningú toca la pantalla. «A punt sense connexió» indica que tots els fulls són al dispositiu. Des del faristol, toca el centre i obre **Índex** per anar a qualsevol cant.

La web i l’aplicació d’Android es compilen amb el mateix codi i comparteixen el faristol, l’índex i la pròxima missa. Per entrar a la web amb la contrasenya cal connexió. Després, amb **Recorda’m durant 30 dies**, la missa queda preparada també al navegador. `npm run test:web` prova la web amb un servei simulat, `npm run test:views` les vistes del faristol, `npm run test:together` les parts de la 1.4.0 juntes i sense connexió, i `npm run test:planner` les plantilles i el full de l’assemblea a la web i amb el pont d’Android simulat.

Si dos dispositius canvien cants o misses diferents, Cantus uneix els canvis. Si han canviat el mateix element, conserva els canvis locals i demana què cal fer.

### Prova instrumentada d’Android

Fes servir un emulador de proves net, en vertical, amb Android 15 o 16 i WebView. Amb els recursos sincronitzats, des de la carpeta Android executa `./gradlew :app:connectedDebugAndroidTest`. El paquet de prova `cat.cantus.faristol.debug` té dades independents de la versió de distribució.

La prova genera un PDF de tres pàgines i simula les respostes del servidor. Comprova l’obertura del PDF amb WebView, la transferència local amb Capacitor, el canvi amb Page Down i un toc, el botó Enrere i l’activació i desactivació del bloqueig de repòs. El codi de la prova només es compila dins de l’APK d’instrumentació. Cal validar a part la connexió del pedal i la detecció del llapis en una tauleta física.

El flux **Cantus · Proves Android** de GitHub Actions compila la versió de distribució i l’APK d’instrumentació. Els signa amb una clau efímera a cada emulador. En mode avió, inicia una sessió simulada, obre el PDF, canvia de pàgina i hi desa un traç. A continuació instal·la una compilació amb un codi superior mitjançant `adb install -r` i comprova que es recuperen la sessió, el document, la pàgina i l’anotació. Els APK de prova amb signatura temporal no es distribueixen.

### Preparar una actualització

Mantén el paquet `cat.cantus.faristol`, l’origen de WebView `https://localhost` i la mateixa clau de distribució. El codi de versió és `major × 10000 + menor × 100 + revisió`. La primera versió és 1.0.0 (10000). Fes servir un codi superior per a cada actualització. Reserva dues xifres per al número menor i dues per a la revisió.

Les pujades de la branca `android/faristol` que canvien l’aplicació activen les proves. Per preparar una versió numerada, crea una etiqueta com ara `android-v1.0.1` al commit de la branca Android i puja-la. GitHub Actions calcula el codi a partir de l’etiqueta. Després de passar les dues proves, descarrega l’artefacte `cantus-unsigned-…` i extreu-ne `app-release-unsigned.apk`. Aquest fitxer encara s’ha de signar.

També es pot compilar localment des de l’arrel del repositori. Exemple per a la versió següent amb Bash i les dependències de desenvolupament indicades més amunt.

```sh
export CANTUS_VERSION_CODE=10001
npm ci
npm test
npm run build
npx cap sync android
(cd android && ./gradlew :app:assembleRelease)
```

Signa només en un ordinador de confiança, amb el magatzem PKCS12 original i el fitxer de contrasenya en carpetes privades fora del repositori. L’àlies és `cantus`. L’script comprova el paquet, la versió, l’empremta del certificat, l’alineació i la signatura i genera també la suma SHA-256.

```sh
export CANTUS_KEYSTORE="$HOME/privat/Cantus-signatura.p12"
export CANTUS_PASSWORD_FILE="$HOME/secrets/Cantus-clau.txt"
scripts/sign-android.sh android/app/build/outputs/apk/release/app-release-unsigned.apk "$HOME/lliurament"
```

Per signar l’artefacte de GitHub Actions, substitueix el primer argument per la ruta de l’APK extret. Pots lliurar l’APK signat directament a l’usuari. Si vols activar l’avís de versió per a tothom, publica una versió estable a GitHub Releases amb l’etiqueta corresponent i adjunta-hi l’APK amb el nom exacte, per exemple `Cantus-1.0.1.apk`. Els esborranys, les versions preliminars i les publicacions sense l’APK correcte s’ignoren. La signatura i la publicació es fan per separat. Ni el magatzem ni la contrasenya s’han de pujar mai a GitHub.
