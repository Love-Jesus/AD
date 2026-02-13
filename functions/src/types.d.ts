// Type declarations for modules without built-in types

declare module 'firebase-functions/v2/firestore' {
  interface DocumentSnapshot {
    data(): any;
    exists: boolean;
    id: string;
  }

  interface DocumentData {
    [key: string]: any;
  }

  interface Event<T = any> {
    data: T;
    params: { [key: string]: string };
    auth?: { uid?: string };
  }

  function onDocumentCreated(
    path: string,
    handler: (event: Event<{ after: DocumentSnapshot }>) => any
  ): any;

  function onDocumentWritten(
    path: string,
    handler: (event: Event<{ before?: DocumentSnapshot; after?: DocumentSnapshot }>) => any
  ): any;

  function onDocumentUpdated(
    path: string,
    handler: (event: Event<{ before: DocumentSnapshot; after: DocumentSnapshot }>) => any
  ): any;

  function onDocumentDeleted(
    path: string,
    handler: (event: Event<{ before: DocumentSnapshot }>) => any
  ): any;
}

declare module 'firebase-functions/v2/https' {
  import type { Request, Response } from 'express';

  export interface FunctionsRequest extends Request {
    rawBody: Buffer;
  }

  export class HttpsError extends Error {
    code: string;
    details?: any;
    constructor(code: string, message: string, details?: any);
  }

  export interface CallableRequest<T = any> {
    data: T;
    auth?: {
      uid: string;
      token: any;
    };
    rawRequest: any;
  }

  export function onRequest(
    handler: (req: FunctionsRequest, res: Response) => any
  ): any;
  export function onRequest(
    options: { [key: string]: any },
    handler: (req: FunctionsRequest, res: Response) => any
  ): any;

  export function onCall<T = any, R = any>(
    handler: (request: CallableRequest<T>) => R
  ): any;
  export function onCall<T = any, R = any>(
    options: { [key: string]: any },
    handler: (request: CallableRequest<T>) => R
  ): any;
}

declare module 'firebase-functions/v2/scheduler' {
  function onSchedule(
    schedule: string,
    handler: (event: { scheduleTime: string }) => any
  ): any;
  function onSchedule(
    options: { [key: string]: any },
    handler: (event: { scheduleTime: string }) => any
  ): any;
}

declare module 'firebase-functions/v2/database' {
  interface DataSnapshot {
    val(): any;
    exists: boolean;
    key: string | null;
  }

  interface Event<T = any> {
    data: T;
    params: { [key: string]: string };
    auth?: { uid?: string };
  }

  function onValueCreated(
    path: string,
    handler: (event: Event<{ after: DataSnapshot }>) => any
  ): any;

  function onValueUpdated(
    path: string,
    handler: (event: Event<{ before: DataSnapshot; after: DataSnapshot }>) => any
  ): any;

  function onValueDeleted(
    path: string,
    handler: (event: Event<{ before: DataSnapshot }>) => any
  ): any;

  function onValueWritten(
    path: string,
    handler: (event: Event<{ before?: DataSnapshot; after?: DataSnapshot }>) => any
  ): any;
}

declare module 'firebase-admin' {
  namespace auth {
    interface DecodedIdToken {
      uid: string;
      [key: string]: any;
    }

    interface Auth {
      verifyIdToken(token: string): Promise<DecodedIdToken>;
      getUser(uid: string): Promise<any>;
    }
  }

  namespace firestore {
    const FieldValue: {
      serverTimestamp(): any;
      arrayUnion(...elements: any[]): any;
      increment(n: number): any; // Added increment
    };

    interface DocumentSnapshot {
      exists: boolean;
      id: string;
      ref: DocumentReference;
      data(): any;
    }
    
    interface QuerySnapshot {
      empty: boolean;
      size: number;
      docs: DocumentSnapshot[];
      forEach(callback: (doc: DocumentSnapshot) => void): void;
    }
    
    interface SetOptions {
      merge?: boolean;
      mergeFields?: string[];
    }

    interface DocumentReference {
      id: string;
      parent: CollectionReference;
      collection(path: string): CollectionReference;
      set(data: any, options?: SetOptions): Promise<any>; // Added optional SetOptions argument
      update(data: any): Promise<any>;
      get(): Promise<DocumentSnapshot>;
    }
    
    interface Query {
      where(field: string, opStr: string, value: any): Query;
      orderBy(field: string, direction?: 'asc' | 'desc'): Query;
      limit(limit: number): Query;
      startAt(...fieldValues: any[]): Query;
      endAt(...fieldValues: any[]): Query;
      startAfter(snapshot: DocumentSnapshot): Query;
      get(): Promise<QuerySnapshot>;
      doc(id?: string): DocumentReference;
      add(data: any): Promise<DocumentReference>;
    }
    
    interface CollectionReference extends Query {
      doc(id?: string): DocumentReference;
      add(data: any): Promise<DocumentReference>;
      parent?: DocumentReference;
    }

    interface Firestore {
      collection(path: string): CollectionReference;
      collectionGroup(path: string): Query;
      runTransaction<T>(updateFunction: (transaction: Transaction) => Promise<T>): Promise<T>;
    }

    interface Transaction {
      get(ref: DocumentReference): Promise<DocumentSnapshot>;
      set(ref: DocumentReference, data: any, options?: SetOptions): Transaction;
      update(ref: DocumentReference, data: any): Transaction;
    }

    class Timestamp {
      static fromMillis(ms: number): Timestamp;
      static fromDate(date: Date): Timestamp;
      toDate(): Date;
      toMillis(): number;
    }
  }

  namespace database {
    interface DataSnapshot {
      val(): any;
      exists(): boolean;
      key: string | null;
    }

    interface Reference {
      get(): Promise<DataSnapshot>;
      set(value: any): Promise<any>;
      update(value: any): Promise<any>;
      child(path: string): Reference;
    }

    interface Database {
      ref(path: string): Reference;
    }
  }
  
  namespace storage {
    interface File {
      getSignedUrl(options: { action: string; expires: number }): Promise<[string]>;
      download(options: { destination: string }): Promise<any>;
    }
    
    interface Bucket {
      file(path: string): File;
      upload(path: string, options?: any): Promise<any>;
    }
    
    interface Storage {
      bucket(name?: string): Bucket;
    }
  }

  const apps: any[]; // Added apps property

  function initializeApp(): any;
  function firestore(): firestore.Firestore;
  function storage(): storage.Storage;
  function auth(): auth.Auth;
  function database(): database.Database;

  export { initializeApp, firestore, storage, auth, database, apps }; // Export apps
}

declare module 'csv-parser' {
  interface CsvParserOptions {
    separator?: string;
    skipLines?: number;
    headers?: boolean | string[];
    mapValues?: (value: any) => any;
    mapHeaders?: (header: string) => string;
  }
  
  function csvParser(options?: CsvParserOptions): any;
  export default csvParser;
}

declare module 'json2csv' {
  export class Parser {
    constructor(options?: {
      fields?: string[];
      delimiter?: string;
      eol?: string;
      quote?: string;
      transforms?: any[];
      header?: boolean;
    });
    
    parse(data: any): string;
  }
  
  export function parse(data: any, options?: {
    fields?: string[];
    delimiter?: string;
    eol?: string;
    quote?: string;
    transforms?: any[];
    header?: boolean;
  }): string;
}

declare module 'uuid' {
  export function v4(): string;
}
