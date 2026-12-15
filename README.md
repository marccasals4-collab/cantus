# Cantus

Cançoner litúrgic interactiu i assistent musical per a organistes. Aplicació web progressiva en català, per a ordinador, tauleta i mòbil.

## Començar

1. Obre el **Cançoner**. Hi ha vuit peces de demostració originals. Per afegir repertori, prem **Importa partitures** o el signe **+**. A la pantalla petita, obre primer el panell de repertori amb la icona de l’esquerra.
2. Tria un fitxer MusicXML, XML o MXL per assajar. També es poden importar PDF i enregistraments. A **Opcions del cant** (···) pots editar autor, referència MD, moment litúrgic, temps, lletra o indicacions, vincular àudio i baixar el MusicXML en la tonalitat de treball.
3. Prem **Reprodueix** o toca una nota per situar el cursor. Les fletxes mouen un compàs i l’espai inicia o pausa la reproducció quan el focus és a la pàgina. El control de mans permet triar un registre d’orgue o piano. Per practicar un fragment, obre la repetició, selecciona el primer i l’últim compàs i activa-la. El nom de la tonalitat restaura l’original.
4. A **Misses**, crea una celebració i afegeix els cants. Pots moure’ls, repetir-los i anotar les estrofes. **Dossier PDF** obre el diàleg d’impressió. Tria A4, desactiva les capçaleres del navegador i escull Desar en PDF. En **Mode missa**, passa de cant amb les fletxes i de pàgina amb Av Pàg i Re Pàg. La pantalla completa i el bloqueig del repòs depenen del navegador.
5. A **Progressions**, tria una cadència o un enllaç, la tònica, el mode i el tempo. Selecciona els acords per veure la posició de les notes al teclat.

## Importa un repertori

A **Importa partitures**, selecciona el ZIP sense descomprimir-lo. S’afegeixen els documents MusicXML i XML i s’ometen els que ja tenen el mateix contingut al cançoner. Les misses i els cants existents es conserven.

Es pot incloure un fitxer opcional `repertori.json` a l’arrel del ZIP amb `version` igual a 1 i una llista `scores` amb una entrada per partitura. Cada entrada ha de contenir `path` amb la ruta dins del ZIP. Admet `sha256`, `title`, `author`, `ref`, `notes`, `moment`, `season`, `also` i `times` (llistes de moments i temps addicionals), `collection` (grup), `forces` (formació) i `keywords`. Al cançoner, obre **Tots els moments** per combinar els filtres disponibles.

## Instal·lació i dades

Obre el web amb connexió fins que indiqui **Disponible sense connexió**. A Chrome o Edge, instal·la l’aplicació des de la barra d’adreces o el menú. A iPhone o iPad, obre el web a Safari i fes servir Compartir i Afegir a la pantalla d’inici. Per rebre una actualització, tanca les pestanyes de Cantus i torna a obrir l’aplicació amb connexió.

Els fitxers i les misses viuen a IndexedDB del navegador. La tonalitat i el tempo es desen per cant i són comuns a totes les misses que l’utilitzen. No hi ha comptes, seguiment ni sincronització al núvol. A **Configuració** pots baixar una còpia ZIP amb totes les dades. Desar-la fora del navegador és especialment important abans de canviar de dispositiu, canviar d’URL o esborrar dades. La restauració substitueix el contingut local després de confirmar-ho. No pugis còpies privades a aquest repositori públic.

## Abast musical

- MusicXML de tipus score-partwise. Si hi ha una part d’orgue o piano amb dos pentagrames, les mans corresponen als dos pentagrames del teclat. Les veus es mostren a la partitura sense duplicar-les a la reproducció. En els altres casos, el primer pentagrama de la primera part es tracta com la mà dreta i la resta com l’esquerra. Es recomana exportar amb dues claus d’orgue o piano, en so real i sense pedal.
- Reproducció local amb Web Audio i tempo constant en negres per minut. L’orgue utilitza mostres estèreo de tubs i el piano és sintetitzat. No hi ha connexió MIDI amb instruments externs. La reproducció recorre els compassos en ordre escrit. Per a salts, caselles, da capo o canvis de tempo, prepara una versió desplegada o fes servir la repetició manual. No interpreta ornaments, dinàmiques o articulacions complexes.
- La transposició cobreix armadures tonals, notes i símbols d’acord MusicXML. Els acords escrits com a text lliure i el contingut d’un PDF no es transposen. Comprova sempre els arranjaments amb canvis d’armadura, veus o notació especial abans de la celebració.
- El PDF és de lectura i impressió. L’àudio usa el reproductor del navegador, independent de la partitura. Les peces de demostració són exercicis propis, sense correspondència amb números del cantoral.
- Per limitar el consum de memòria, el visor admet fins a 60 pàgines de PDF, 30.000 notes i 20 MB de MusicXML per partitura. Divideix els reculls extensos.

## Orgue de tubs

A **Mans i instrument** pots triar l’**Orgue litúrgic**, que combina els dos registres i dona més presència a la melodia, l’**Orgue suau** per al cant recollit o l’**Orgue ple** per a les parts solemnes. La tria també s’aplica a les progressions harmòniques.

Les 42 mostres estèreo provenen de [VCSL Pipe Organ](https://github.com/sgossner/VCSL/tree/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e/Aerophones/Edge-blown%20Aerophones/Pipe%20Organ), enregistrat per Simon Dalzell (Ivy Audio) i distribuït per Versilian Studios sota [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). Els bancs parteixen de les carpetes Quiet i Loud del manual. Els fitxers es distribueixen amb Cantus per poder tocar sense connexió.

Cada MP3 conté set mostres de 3,5 segons amb l’atac original, el nivell ajustat i una fusió gradual de la zona de sosteniment. Les notes arrel van del MIDI 36 al 96 en salts de tres semitons. El bucle comença a 1,12 s de cada mostra i acaba al punt indicat a loops.json en fotogrames a 44,1 kHz. La reverberació s’afegeix en reproduir.

## Desenvolupament

Amb Node.js 24 i npm, executa les ordres següents.

```sh
npm ci
npm test
npm run dev
```

Per comprovar la PWA de producció, executa `npm run build` i després `npm run preview`. La carpeta `dist` conté els fitxers estàtics, les icones i el service worker amb els recursos versionats. Serveix-la per HTTPS o a localhost. `npm run portable` genera una còpia independent en un sol fitxer HTML per provar-la a l’ordinador. Les dades d’aquest fitxer estan separades de les del web.

## Publicació

A **Settings → Pages → Build and deployment**, tria **GitHub Actions** com a origen. El flux de publicació de la branca main comprova el projecte amb Node 24, compila i publica només el contingut de dist. També es pot llançar manualment des d’Actions.

React i TypeScript per a la interfície, OpenSheetMusicDisplay per a la notació, PDF.js per als documents, fflate per als fitxers comprimits, Lucide per a les icones, Inter i Source Serif 4 per a la tipografia. Els recursos s’inclouen a la compilació.
