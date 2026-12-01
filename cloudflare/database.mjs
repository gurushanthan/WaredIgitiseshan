export class DurableObjectDatabase {
  constructor(getStorage) {
    this.getStorage = getStorage
  }

  exec(query) {
    for (const statement of query.split(';').map(value => value.trim()).filter(Boolean)) {
      this.getStorage().sql.exec(statement)
    }
  }

  prepare(query) {
    const execute = (...values) => this.getStorage().sql.exec(query, ...values)
    return {
      all: (...values) => execute(...values).toArray(),
      get: (...values) => execute(...values).toArray()[0],
      run: (...values) => {
        execute(...values)
        const changes = this.getStorage().sql.exec('SELECT changes() AS changes').toArray()[0]?.changes || 0
        return { changes }
      },
    }
  }

  transactionSync(callback) {
    return this.getStorage().transactionSync(callback)
  }
}