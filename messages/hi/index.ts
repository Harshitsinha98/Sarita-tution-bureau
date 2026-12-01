// All user-facing text for this language, split by area. Keys must match in hi/ and en/.
import admin from "./admin.json";
import adminTeachers from "./adminTeachers.json";
import core from "./core.json";
import landing from "./landing.json";
import legal from "./legal.json";
import notify from "./notify.json";
import parent from "./parent.json";
import student from "./student.json";
import teacher from "./teacher.json";

const messages = { ...core, ...landing, ...legal, ...admin, ...adminTeachers, ...teacher, ...parent, ...student, ...notify };
export default messages;
