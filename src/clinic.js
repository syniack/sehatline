// Simulated clinic data + booking store for SehatLine.
// In production this layer swaps for the clinic's real EHR/schedule API.
'use strict';

const DOCTORS = [
  { id: 'dr-ayesha', name: 'Dr. Ayesha Khan', specialty: 'General Physician', specialtyUr: 'general doctor',
    days: ['Monday', 'Wednesday', 'Friday'], slots: ['10:00 AM', '11:30 AM', '4:00 PM', '5:30 PM'], fee: 1500 },
  { id: 'dr-bilal', name: 'Dr. Bilal Ahmed', specialty: 'Child Specialist', specialtyUr: 'bachon ke doctor',
    days: ['Tuesday', 'Thursday', 'Saturday'], slots: ['12:00 PM', '2:00 PM', '6:00 PM'], fee: 2000 },
  { id: 'dr-fatima', name: 'Dr. Fatima Noor', specialty: 'Gynecologist', specialtyUr: 'khawateen ki doctor',
    days: ['Monday', 'Tuesday', 'Thursday'], slots: ['11:00 AM', '1:00 PM', '3:30 PM'], fee: 2500 },
  { id: 'dr-omar', name: 'Dr. Omar Sheikh', specialty: 'Dentist', specialtyUr: 'daanton ke doctor',
    days: ['Wednesday', 'Friday', 'Saturday'], slots: ['10:30 AM', '12:30 PM', '7:00 PM'], fee: 1800 },
];

class Clinic {
  constructor() {
    this.doctors = DOCTORS;
    this.appointments = new Map(); // id -> appointment
    this.counter = 1000;
    // Pre-seed one existing appointment so reschedule/cancel flows demo well.
    this.book({ doctorId: 'dr-ayesha', patient: 'Ahmed Raza', phone: '+923001234567',
                day: 'Friday', slot: '4:00 PM' });
  }

  findDoctor(text) {
    const t = text.toLowerCase();
    return this.doctors.find(d =>
      t.includes(d.name.split(' ')[1].toLowerCase()) ||
      t.includes(d.specialty.toLowerCase()) ||
      t.includes(d.specialtyUr) ||
      (d.id === 'dr-bilal' && /(child|bach|kid|beta|beti)/.test(t)) ||
      (d.id === 'dr-fatima' && /(women|khawateen|gyn|pregnan|hamal)/.test(t)) ||
      (d.id === 'dr-omar' && /(dent|daant|tooth|teeth)/.test(t)) ||
      (d.id === 'dr-ayesha' && /(general|bukhar|fever|flu|checkup)/.test(t))
    ) || null;
  }

  isSlotTaken(doctorId, day, slot) {
    for (const a of this.appointments.values()) {
      if (a.doctorId === doctorId && a.day === day && a.slot === slot && a.status === 'booked') return true;
    }
    return false;
  }

  availableSlots(doctor, day) {
    if (!doctor.days.includes(day)) return [];
    return doctor.slots.filter(s => !this.isSlotTaken(doctor.id, day, s));
  }

  book({ doctorId, patient, phone, day, slot }) {
    if (this.isSlotTaken(doctorId, day, slot)) return null;
    const id = 'SH-' + (++this.counter);
    const appt = { id, doctorId, patient, phone, day, slot, status: 'booked' };
    this.appointments.set(id, appt);
    return appt;
  }

  findByPhone(phone) {
    return [...this.appointments.values()].filter(a => a.phone === phone && a.status === 'booked');
  }

  reschedule(id, day, slot) {
    const a = this.appointments.get(id);
    if (!a || this.isSlotTaken(a.doctorId, day, slot)) return null;
    a.day = day; a.slot = slot;
    return a;
  }

  cancel(id) {
    const a = this.appointments.get(id);
    if (!a) return null;
    a.status = 'cancelled';
    return a;
  }

  doctorById(id) { return this.doctors.find(d => d.id === id); }
}

module.exports = { Clinic, DOCTORS };
