// Classroom routines: one source for routines.html (the grid) and routine.html (one page each).
// Written for other teachers. Steps are what happens in the room, in order.
window.ROUTINE_GROUPS = [
  { id: 'start', name: 'Starting class', color: 'var(--c-working)', superRoutine: true,
    blurb: 'Class starts without the teacher asking anyone to sit down or log in. These run in this order, every class, all three periods.' },
  { id: 'during', name: 'During class', color: 'var(--c-goal)',
    blurb: 'Keeps work time running: where to look, how to get everyone\'s attention, how to get help, and who does what.' },
  { id: 'end', name: 'Ending class', color: 'var(--c-eld)', superRoutine: true,
    blurb: 'The last minutes run the same way every day, and the room is safe to leave.' },
  { id: 'week', name: 'The week', color: 'var(--c-agenda)',
    blurb: 'The same rhythm every week: one deadline, one bank of time, one Friday reflection.' },
  { id: 'email', name: 'Email', color: 'var(--c-connect)',
    blurb: 'From semester 2, everything between students and the teacher runs by email. Set up in week one, then used every week.' },
  { id: 'early', name: 'When the work is done', color: 'var(--c-deliverable)',
    blurb: 'What a student does once today\'s work is finished and turned in: earn points back first, then go further.' },
  { id: 'learning', name: 'Feedback', color: 'var(--c-standard)',
    blurb: 'How work that isn\'t there yet turns into a next step.' }
];

window.ROUTINES = [
  // ---------------- STARTING CLASS ----------------
  { slug: 'door-greeting', group: 'start', title: 'Door Greeting',
    tagline: 'A routine for making every student feel seen on the way in.',
    intro: 'The teacher stands at the door as students arrive and greets each one by name. A new student is placed in a group on their first day instead of being left to find one.',
    steps: [
      'Before the bell, stand at the door. Say each student\'s name and hello as they walk in.',
      'At the bell, step in; the 3-Minute Snapshot takes over.',
      'A new student: introduce them to one group by name, with one thing about each side ("this is ___, they like building too").',
      'Give the new student a role in that group for their first week (see Group Roles).'
    ],
    purpose: 'Names are the cheapest way to tell someone they matter. A student who has been greeted by name is easier to redirect later, and a new student with a group has somewhere to belong.',
    application: 'The passing period before each class, in every period. New students on their first day.',
    launch: [
      'If standing at the door clashes with getting the board ready, greet from the board instead and keep the goodbye at the door (see Goodbye at the Door).',
      'Use names warmly, not in every sentence; overdone, it sounds like a sales script.'
    ],
    related: ['backpacks', 'goodbye', 'group-roles'] },

  { slug: 'backpacks', group: 'start', title: 'Backpacks to the Side',
    tagline: 'A routine for keeping distractions out of reach.',
    intro: 'Every backpack goes to the side of the room at the start of class and stays there until the last two minutes. Phones, toys and perfume or cologne stay in the bag, far from the desks.',
    steps: [
      'Come in and put your backpack along the side wall. Never the wall with the door: bags there block the fire exit.',
      'Take only what you need for class to your seat.',
      'Once class has started, the teacher walks the room and checks that every bag made it to the side, with none kept under a table or desk.',
      'In the last two minutes, tables collect their bags one at a time (see Table-by-Table Dismissal).'
    ],
    purpose: 'Distractions across the room are far less tempting than distractions under the desk. This routine has majorly cut down on phone, toy and spray problems compared with the year before.',
    application: 'Every class, every day, as students come in.',
    launch: [
      'Pick the bag wall once and keep it the same all year. It must not be the wall with the door, or bags end up blocking the fire exit.',
      'The walk-through is the part that makes it work: a few students will quietly keep a bag at their feet. Walk the room once class is underway, while everyone is on the warm-up.',
      'It applies to everyone, so no one is being singled out.'
    ],
    related: ['bell-snapshot', 'table-dismissal'] },

  { slug: 'bell-snapshot', group: 'start', title: '3-Minute Snapshot',
    tagline: 'A routine for getting every student into the warm-up without watching a timer.',
    intro: 'Students start the day\'s warm-up (a gamified web quiz) the moment the bell rings. Three minutes after the bell, the teacher looks once around the room and grades what they see. One check, one grade, no timer to watch.',
    steps: [
      'At the bell, sit down, log in and join the day\'s warm-up quiz.',
      'Three minutes after the bell, the teacher takes one snapshot of the room.',
      'Working on the warm-up: 10/10. Started but not there yet: 5/10 (50%). Not started: 0.',
      'Every student present who isn\'t doing the warm-up costs the class 30 seconds of Friday game time (see Time Bank).'
    ],
    purpose: 'It gives the few stragglers both a carrot and a stick: a grade of their own, and the class\'s game time. And it is far less work than a running timer: the teacher checks once, at three minutes, and is free to take attendance until then.',
    application: 'The first three minutes of every class, every day, in every period.',
    launch: [
      'Grade only what you see at the three-minute mark; don\'t go back and change it. Being engaged earns the 10, not being first.',
      'The snapshot is about the warm-up, not about arrival. Students who come in late are handled by the school\'s own attendance rules, not by this grade.',
      'Say the cost out loud on the first days ("4 people not on the warm-up: that\'s 2 minutes"), so the class connects the snapshot to Friday.'
    ],
    grading: 'A 10-point warm-up grade each day: 10 working, 5 started, 0 not started.',
    related: ['web-quiz', 'time-bank'] },

  { slug: 'web-quiz', group: 'start', title: 'Gamified Web Quiz',
    tagline: 'A routine for checking what stuck from yesterday.',
    intro: 'Class starts with a short game-style quiz on the previous day\'s work, on Blooket or Wayground. It is the warm-up the 3-Minute Snapshot checks.',
    steps: [
      'The code is on the board before the bell; students join on Blooket or Wayground.',
      'The quiz covers the previous day\'s assignment, about 5 minutes.',
      'At the three-minute mark the teacher takes the snapshot (see 3-Minute Snapshot).',
      'The results decide what to go over again before today\'s work.'
    ],
    purpose: 'A daily check on every student\'s memory of yesterday, and an entry task that needs no instructions. Because it is a game, students start it without being asked.',
    application: 'The first five minutes of every class, every day.',
    launch: [
      'Keep it short: a few questions, all on yesterday. It is a warm-up, not a test.',
      'Read the results before moving on; the question most students missed is the first thing to reteach.',
      'Its partner at the other end of class is the Exit Ticket.'
    ],
    related: ['bell-snapshot', 'exit-ticket', 'hook'] },

  { slug: 'hook', group: 'start', title: 'Hook',
    tagline: 'A routine for making the start of a lesson stick.',
    intro: 'In the first minutes of a new lesson, students see something surprising or something they feel: a demo that goes wrong, a strange object on the table, a question with a surprising answer. Then the lesson answers it.',
    steps: [
      'Before class, pick one surprise tied to the day\'s main idea (a mechanism that fails, a "which one lifts more?" bet, a photo of a real machine).',
      'Right after the warm-up quiz, show it, with no explanation yet.',
      'Students guess or vote: what happened, why, what will happen next.',
      'The lesson gives the answer; the exit ticket can come back to it.'
    ],
    purpose: 'Novelty and emotion are what make a memory stick. A hook gives students a question they want answered before the content arrives.',
    application: 'The start of a new unit or a new concept, not every day.',
    launch: [
      'Keep it to two or three minutes, so the rest of the day still fits.',
      'The surprise has to point at the idea; a fun clip that doesn\'t connect is a distraction.'
    ],
    related: ['web-quiz'] },

  // ---------------- DURING CLASS ----------------
  { slug: 'agenda-board', group: 'during', title: 'Agenda Board',
    tagline: 'A routine for answering "what should I be doing?" without asking.',
    intro: 'The agenda board is on the screen for all of class, every day. It shows what we are doing, in what order, and for how long.',
    steps: [
      'The board shows today\'s goal in student language.',
      'It shows what you should be working on right now.',
      'It lists the steps of the lesson, each with a time.',
      'It shows what is due Sunday, and how today connects to yesterday and what is next.'
    ],
    purpose: 'A student who is lost can look up and find out what to do. It also keeps the teacher to the plan and the times they set.',
    application: 'All of class, every day, in every period. It is this website.',
    launch: [
      'Point to the board before answering "what do I do?": the first few weeks of that teach students to look there first.',
      'Update the day to match what actually happened, so the board is also a record of what was taught.'
    ],
    related: ['sunday-deliverable'] },

  { slug: 'countdown', group: 'during', title: '3-2-1 Countdown',
    tagline: 'A routine for getting attention without cutting students off.',
    intro: 'Before the attention getter, the teacher counts down, so students have a chance to finish what they are saying.',
    steps: [
      'Say "3… 2… 1…" out loud.',
      'Students use the count to end their conversations. Anyone on a Chromebook puts the lid halfway down.',
      'Give the attention getter ("waterfall, waterfall").',
      'The room is quiet, lids are half down and eyes are up; give the next direction.'
    ],
    purpose: 'The countdown is a fair warning, so the attention getter lands on a room that is already winding down instead of interrupting people mid-sentence.',
    application: 'Any time the whole class is needed: before directions, before a mini-lesson, before a transition.',
    launch: [
      'Lids half down, not closed: the screen is out of the way, and the work is still there when students open it again.',
      'Look along the tables for any lid still up before giving the direction; directions only land when eyes are up.',
      'For a louder room, use Clap Once, Clap Twice instead.'
    ],
    related: ['clap'] },

  { slug: 'clap', group: 'during', title: 'Clap Once, Clap Twice',
    tagline: 'A routine for getting a loud room\'s attention without raising your voice.',
    intro: 'The teacher speaks at normal volume. Students who hear it clap, and the clapping carries the message to everyone who didn\'t.',
    steps: [
      'Say, at normal volume: "If you can hear me, clap once."',
      'The students who heard clap once.',
      'Say: "If you can hear me, clap twice."',
      'Now the whole room claps twice and is quiet; give the next direction.'
    ],
    purpose: 'Students who are deep in a build or a conversation don\'t hear a voice, but they do hear their classmates clap. The room quiets itself, and the teacher never has to shout.',
    application: 'Work time and group builds, when the room is too loud for a countdown to be heard.',
    launch: [
      'Say it once, calmly, and wait; repeat the second line (clap three times) if a corner of the room is still talking.',
      'Give the direction straight after the last clap, while the room is quiet.'
    ],
    related: ['countdown'] },

  { slug: 'help-queue', group: 'during', title: 'Help Queue',
    tagline: 'A routine for getting help without calling out.',
    intro: 'Students who need the teacher join an online help queue instead of calling out or getting up.',
    steps: [
      'Join the queue from Class Links, using the code on the board.',
      'Keep working on what you can while you wait.',
      'The teacher comes to students in the order they joined.'
    ],
    purpose: 'Getting help is fair, and nobody calls out or leaves their seat to find the teacher.',
    application: 'Work time, whenever several students need help at once.',
    launch: [
      'Show the queue on the board so students can see where they are in line; it keeps them working instead of waving.',
      'Ask students to write what they are stuck on when they join, so the visit is short.'
    ],
    related: ['agenda-board'] },

  { slug: 'group-roles', group: 'during', title: 'Group Roles',
    tagline: 'A routine for making sure everyone in a group has a job.',
    intro: 'In every group activity, each student gets a distinct role, assigned by age, so there is never an argument about who does what.',
    steps: [
      'Before group work starts, the board lists the activity\'s roles in order (for a bridge test: Loader, Spotter, Recorder, Checker).',
      'In each group, the oldest student takes the first role, the second oldest the second, and so on down to the youngest.',
      'Each role has its own job for that activity.',
      'Students do their own role\'s job and can say what they did to help.'
    ],
    purpose: 'It removes the argument about who does what, and every student has something they are responsible for.',
    application: 'Every group project and every piece of group work, including pair coding (pilot and navigator) and table builds.',
    launch: [
      'Age order is quick and can\'t be disputed: students settle it by comparing birthdays, which takes under a minute.',
      'Change which role comes first from activity to activity, so the oldest student isn\'t always the leader.'
    ],
    related: ['door-greeting'] },

  { slug: 'restroom', group: 'during', title: 'Restroom and Water Breaks',
    tagline: 'A routine for leaving the room without leaving the lesson behind.',
    intro: 'Leaving the room follows the school\'s own convention: every trip out gets an electronic hall pass, only a few students are ever out at once, and every pass has a time limit.',
    steps: [
      'Make an e-hall pass before you leave the room.',
      'No more than 2 students may be out of the room at once, for any reason.',
      'Friends may not be out at the same time.',
      'You have 3 minutes; up to 6 minutes in special circumstances.',
      'Over 6 minutes is not allowed and is logged in the school\'s behavior tracking system (Kickboard).'
    ],
    purpose: 'Students can always take care of themselves, while the room never empties out and the hallway never turns into a meeting place. Because it is the school\'s system, the same rules hold in every classroom.',
    application: 'Any time during class, in every period, for the restroom, water or any other reason to leave the room.',
    launch: [
      'Check the e-hall pass screen before approving a new pass: two students already out means wait.',
      'Keep the pairing rule simple: if two friends ask in a row, the second waits until the first is back.',
      'Log an over-6-minute pass the same way every time, so it never feels personal.'
    ],
    related: ['help-queue', 'agenda-board'] },

  { slug: 'chromebooks', group: 'during', title: 'Chromebooks',
    tagline: 'A routine for one cart of Chromebooks shared by every class.',
    intro: 'The room has one cart of Chromebooks, numbered 1 to 36. Students are numbered too, not tables: each student\'s number is the Chromebook they use and are responsible for, in every class.',
    steps: [
      'At the start of each semester, every student in a class gets a number, in alphabetical order.',
      'Your number is your Chromebook. Use that one every day, and tell the teacher straight away if something is wrong with it.',
      'One class (in this room, 8th grade) takes the Chromebooks out of the cart and puts them on the tables.',
      'At the end of each class, leave your Chromebook on the table for the next class.',
      'The last class of the day puts every Chromebook back in the cart, in its numbered slot.'
    ],
    purpose: 'A number on a student is something they carry with them; a number on a table gets peeled off or ignored. If a Chromebook is damaged or missing, its number says who used it, in which class.',
    application: 'Every class, every day. Numbers are reset at the start of each semester.',
    launch: [
      'Number students, not tables: labels and stickers on tables don\'t last.',
      'Keep each class\'s number list where you can see it, so a problem with Chromebook 14 points to one student per period.',
      'Make plugging in part of putting the cart away, so every Chromebook starts the next day charged.'
    ],
    related: ['kit-boxes', 'clean-up'] },

  { slug: 'kit-boxes', group: 'during', title: 'Kit Boxes',
    tagline: 'A routine for hands-on materials that all come back.',
    intro: 'Hands-on materials live in kit boxes. The teacher hands out one box per student whenever the class builds, and the box lists every part inside, so it can be checked when it comes back.',
    steps: [
      'On a building day, the teacher hands each student a kit box.',
      'Use only the parts in your own box.',
      'Before you hand it back, check your box against the parts list on it.',
      'Hand the box to the teacher, who checks it against the same list.'
    ],
    purpose: 'Loose shared materials go missing. A box per student with its parts list on the outside makes a missing part visible at the moment it goes missing, and makes each student responsible for one complete kit.',
    application: 'Any lesson where students build or work with their hands.',
    launch: [
      'Print the parts list on the box itself, not on a separate sheet that can get lost.',
      'Collect the boxes before clean-up starts, so there is time to check them.'
    ],
    related: ['chromebooks', 'clean-up'] },

  // ---------------- ENDING CLASS ----------------
  { slug: 'exit-ticket', group: 'end', title: 'Exit Ticket',
    tagline: 'A routine for finding out what stuck today.',
    intro: 'Class ends with a graded exit ticket. Together with the morning warm-up quiz, it tells the teacher what to reteach.',
    steps: [
      'In the last few minutes of class, students complete a short graded exit ticket.',
      'It is due before the bell.',
      'The teacher uses the results to decide what to reteach the next day.'
    ],
    purpose: 'It is a daily check on every student, and because it is graded, students keep paying attention all the way to the end of class.',
    application: 'The last few minutes of every class, Monday to Thursday. On Fridays the Friday Progress Email takes its place.',
    launch: [
      'Don\'t post it until class starts, so students can\'t complete it early.',
      'After a build, one good question is "Where else have you seen this?": students name one place outside class they\'ve seen that gear, lever or linkage.'
    ],
    grading: 'Graded every day, like the warm-up.',
    related: ['web-quiz', 'clean-up', 'friday-email'] },

  { slug: 'clean-up', group: 'end', title: 'Clean-Up',
    tagline: 'A routine for ending the day the same way every time.',
    intro: 'Near the end of the last class of the day, the board switches to clean-up on its own and plays the clean-up song.',
    steps: [
      'When the clean-up song starts, stop working.',
      'Put your materials and Chromebook away.',
      'Sit down and wait for your table to be called (see Table-by-Table Dismissal).'
    ],
    purpose: 'The board starts clean-up, not the teacher, so it happens at the same time every day and nobody loses track of the clock.',
    application: 'The end of the last period of the day (Monday to Thursday; Fridays end on game time), and the end of after-school robotics club.',
    launch: [
      'Start it 7 minutes before the bell in a regular class and 10 minutes before the end of a build-heavy club, which has more to put away.'
    ],
    related: ['table-dismissal', 'exit-ticket', 'chromebooks', 'kit-boxes'] },

  { slug: 'table-dismissal', group: 'end', title: 'Table-by-Table Dismissal',
    tagline: 'A routine for getting bags back without a rush to the door.',
    intro: 'In the last two minutes of class, tables collect their bags one at a time and sit back down. Nobody leaves until everyone is seated.',
    steps: [
      'Two minutes before the bell, call one table to get their bags.',
      'That table gets their bags and sits back down before the next table is called.',
      'Call the next table, and so on, until every table has its bags.',
      'When every student is seated with their bag, dismiss the class.'
    ],
    purpose: 'Bags along one wall mean a crowd at that wall if everyone goes at once. One table at a time keeps the room calm and safe, and sitting back down stops a line forming at the door before the bell.',
    application: 'The last two minutes of every class, after clean-up and the exit ticket.',
    launch: [
      'Call first the table that was quickest to clean up or most focused that day; it turns the order into a small reward.',
      'If a table rushes or doesn\'t sit back down, they go last next time.'
    ],
    related: ['backpacks', 'clean-up', 'goodbye'] },

  { slug: 'goodbye', group: 'end', title: 'Goodbye at the Door',
    tagline: 'A routine for making every student feel seen on the way out.',
    intro: 'The second half of the Door Greeting: the teacher says goodbye to each student by name as they leave.',
    steps: [
      'At dismissal, stand at the door.',
      'Say goodbye to each student by name.',
      'Add one word for anyone who had a good day.'
    ],
    purpose: 'The last thing a student hears from class is their own name. It closes the day on a good note, even after a hard one.',
    application: 'Dismissal, every class.',
    launch: [
      'If greeting at the door in the morning is hard to fit in, keep this half: it is the easier one, since the room is already clean.'
    ],
    related: ['door-greeting', 'table-dismissal'] },

  // ---------------- THE WEEK ----------------
  { slug: 'time-bank', group: 'week', title: 'Time Bank',
    tagline: 'A routine for making a slow start cost something.',
    intro: 'Each class starts the week with 30 minutes of Friday game time in the bank. Time comes out of it at the 3-Minute Snapshot, and whatever is left on Friday is theirs.',
    steps: [
      'On Monday, the class has 30 minutes in the bank.',
      'Every day at the 3-Minute Snapshot, the class loses 30 seconds for each student present who isn\'t doing the warm-up.',
      'The teacher can also take time out for a slow transition later in class.',
      'On Friday, whatever is left is game time.'
    ],
    purpose: 'It gives the whole class a reason to start quickly, as a number they can watch all week. Counting students at one moment is concrete for them and easy for the teacher, much easier than timing how long the class took to settle.',
    application: 'All week in every period; the payout is on Friday. The agenda board keeps the count.',
    launch: [
      'Show the number every day, not just on Friday, so students can see what they\'ve kept.',
      'Say the cost right after the snapshot ("3 people: a minute and a half"); the link between the moment and the minutes is what changes behaviour.'
    ],
    related: ['bell-snapshot', 'sunday-deliverable'] },

  { slug: 'sunday-deliverable', group: 'week', title: 'Sunday Deliverable',
    tagline: 'A routine for always knowing when something is due.',
    intro: 'There is one big summative project grade each week. It is always due Sunday night and graded Monday morning.',
    steps: [
      'The week\'s deliverable is on the agenda board all week.',
      'Students work toward it in class each day.',
      'It is due Sunday night.',
      'The teacher grades it Monday morning.'
    ],
    purpose: 'Students never have to wonder when something is due: it is always Sunday night. One fixed deadline is easier to remember than a different one for every assignment.',
    application: 'Every week, in every class.',
    launch: [
      'Keep the day and time the same every single week; the point is that it never changes.'
    ],
    grading: 'The week\'s one summative grade.',
    related: ['agenda-board', 'time-bank'] },

  { slug: 'friday-email', group: 'week', title: 'Friday Progress Email',
    tagline: 'A routine for students owning their progress, every Friday.',
    intro: 'On the last day of each school week, students write one email about their week instead of an exit ticket. They send it to any trusted adult with the teacher on Cc, or just to the teacher.',
    steps: [
      'Last day of the week, in the exit-ticket slot: open the Friday Email template from Class Links.',
      'Write what we did in class this week, your grade right now, and what you need to do to keep it up or raise it.',
      'Send it to a trusted adult with the teacher on Cc, or just to the teacher.',
      'Reply to every email the teacher sent you this week.',
      'Absent on Friday? Write it at the start of your next class.'
    ],
    purpose: 'Students learn to use and organise an inbox, and keeping home in the loop becomes their job. The teacher also knows they are reading the emails they get.',
    application: 'Every Friday (or the last day of a short week), in place of that day\'s exit ticket.',
    launch: [
      'Start it only after Email Setup Week, so everyone can already send to the teacher.',
      'A trusted adult is any adult the student picks; they can always send it just to the teacher instead.'
    ],
    grading: 'A formative with a short checklist: subject, greeting, update, sign-off.',
    credit: 'Adapted from an idea shared by @heymrsbond.',
    related: ['email-setup', 'exit-ticket'] },

  // ---------------- EMAIL ----------------
  { slug: 'email-setup', group: 'email', title: 'Email Setup Week',
    tagline: 'A routine for setting up email with every student in the first week.',
    intro: 'In the first week of a semester, every student sends the teacher a first email, makes a label that catches all the teacher\'s emails, and learns one filter. Everything that runs by email afterwards depends on it.',
    steps: [
      'Send the teacher a first email from your school account (the "Hello" template on Class Links).',
      'Make a label, with a filter that puts every email from the teacher under it.',
      'Make one filter that keeps some email out of your inbox (for example, a newsletter).',
      'Reply to the email the teacher sends back. That reply proves it all works.'
    ],
    purpose: 'Email literacy: students can use and organise an inbox. It also sets up the Friday email and emailed requests for the rest of the semester.',
    application: 'The first week of every semester.',
    launch: [
      'Check before the first day that school accounts let students make labels and filters.',
      'Show both request templates (Future Engineer and Regrade) the same week.'
    ],
    grading: 'The first email, the label and the filter are graded as a week-one formative.',
    related: ['emailed-requests', 'friday-email'] },

  { slug: 'emailed-requests', group: 'email', title: 'Emailed Requests',
    tagline: 'A routine for asking for extra-credit review or a regrade.',
    intro: 'Students email the teacher extra-credit work ("Future Engineer" tasks) and regrade requests using a template from Class Links. It replaces the old request form.',
    steps: [
      'Open the right template on Class Links: "Future Engineer" or "Regrade Request".',
      'Future Engineer: name the assignment the task is from, copy the task word for word, and add your own proof that you did it.',
      'Regrade Request: fill in every line: the exact assignment name from the gradebook, your grade now, a link to your work (shared with the teacher), and what you fixed.',
      'Send it from your school account.',
      'Reply if the teacher asks you something.'
    ],
    purpose: 'One thread per request: students practise the email skills from week one, and the teacher answers in the same thread instead of matching form rows to emails.',
    application: 'Any time a student finishes an extra-credit task or wants a regrade.',
    launch: [
      'A fixed subject line ("Regrade Request: assignment name") lets one inbox filter gather every request for grading day.'
    ],
    related: ['email-setup', 'not-yet'] },

  // ---------------- WHEN THE WORK IS DONE ----------------
  { slug: 'finishing-early', group: 'early', title: 'Finishing Classwork Early',
    tagline: 'A routine for knowing exactly what to do next when the work is done.',
    intro: 'A student who has finished and turned in the day\'s work never has to ask "what now?". There is a fixed order: Future Engineer first, because it can earn points back, then something from the Early Finisher Options.',
    steps: [
      'Turn in today\'s work first.',
      'Do a Future Engineer task: the optional challenge on any assignment. It can earn points back on an earlier assignment, such as a missed exit ticket.',
      'Finished that too? Open the Early Finisher Options document (the red "Did you finish early?" box on Class Links) and pick one.',
      'Invited to Extra Robotics? You can work there instead of the Early Finisher Options.',
      'Keep at it until the teacher calls the class back for the exit ticket or clean-up.'
    ],
    purpose: 'Early finishers stay busy with something worth doing, and the first thing they do is repair their own grade. Nobody sits idle or distracts the students still working.',
    application: 'Any work time, in every period, once a student\'s work is turned in.',
    launch: [
      'Each assignment has its Future Engineer options at the bottom, each with clear success guidelines, so students can start without asking.',
      'Put the Early Finisher Options link somewhere bright and permanent; on Class Links it is the first thing on the page.',
      'Students who want much more than this have their own routine: Extra Robotics.'
    ],
    related: ['extra-robotics', 'emailed-requests', 'help-queue'] },

  { slug: 'extra-robotics', group: 'early', title: 'Extra Robotics',
    tagline: 'A routine for students who want to go far beyond the class.',
    intro: 'Extra Robotics is a separate, self-paced Google Classroom, by invitation only. It holds stand-alone lessons a student can work through with no teacher help: circuits with batteries and LEDs, digital logic, game design, 3D modeling, bridges, simple machines and more.',
    steps: [
      'The teacher invites you to the Extra Robotics class; there is no sign-up.',
      'Finish and turn in today\'s work, and do a Future Engineer task.',
      'Then pick either one: Extra Robotics or the Early Finisher Options.',
      'Open the Extra Robotics class and pick up where you left off.',
      'Each lesson stands alone: follow its steps, and check your work against the answers in the doc.',
      'Need parts for a lesson (batteries, LEDs, building pieces)? Ask the teacher for them.',
      'Finished a lesson? Show the teacher in person; that is how it counts as done.',
      'Ask for help through the Help Queue only when the doc can\'t answer it.'
    ],
    purpose: 'Students who are ahead get somewhere real to go, at their own pace, without the teacher having to plan an extra lesson for them.',
    application: 'Work time, for invited students who are caught up and want more; also at home.',
    launch: [
      'Every Extra Robotics doc is written to be finished alone: each step says what to open, click, type or build, and each challenge has its answer.',
      'Keep it separate from the class: it is a different Classroom, so regular students aren\'t buried in extra material. It is separate from VEX club too.'
    ],
    grading: 'Not graded. A lesson the student has shown the teacher in person earns Kickboard points.',
    related: ['finishing-early'] },

  // ---------------- FEEDBACK ----------------
  { slug: 'not-yet', group: 'learning', title: 'Not Yet',
    tagline: 'A routine for turning a low score or a failed build into a next step.',
    intro: 'Work that isn\'t there is "not yet," not a fail. The teacher praises how students worked (effort, strategy, focus, improvement), not how smart they are, and every "not yet" comes with something to try.',
    steps: [
      'When a build, model or assignment isn\'t there, say or write "Not yet," never "wrong" or "failed."',
      'Name what isn\'t working, then one thing to try: "Not yet: … Try …"',
      'When a student says "I can\'t do it," finish the sentence: "…yet."',
      'Praise the process you saw: the strategy, the test, the fix, the improvement.',
      'The student tries again and emails a regrade request (see Emailed Requests).'
    ],
    purpose: 'Engineering already works this way: prototypes fail, get tested and get redesigned. This makes it explicit, so a low score reads as a path back instead of a verdict.',
    application: 'Feedback in every class: during work time, in comments on work, and on regrades.',
    launch: [
      'Praise to use: "You tested three versions before this one worked." "You changed your strategy when the first one didn\'t work." "This is better than your last one. What did you change?"',
      'Comment stems: "Not yet: the arm doesn\'t clear the wall. Try a longer lever." "Not yet: I can\'t tell how this would be built. Try labelling each part with its size."'
    ],
    related: ['emailed-requests'] }
];
